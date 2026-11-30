// Runs each of the app's models with ONNX Runtime's WebAssembly and WebGPU execution providers, on the same input,
// and reports load time, first run, median of the next runs and how close the outputs are. The WebGPU build of
// ONNX Runtime (JSEP) also has the WebAssembly provider, so both run from one runtime. Open bench/webgpu.html.
import type * as Ort from 'onnxruntime-web/webgpu'
import asyncifyWasm from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url'
import asyncifyModule from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url'
import jspiWasm from 'onnxruntime-web/ort-wasm-simd-threaded.jspi.wasm?url'
import jspiModule from 'onnxruntime-web/ort-wasm-simd-threaded.jspi.mjs?url'
import { fetchModelFile } from '../src/ai/onnxRuntime'

// ?build=jspi uses the WebGPU build that suspends with JavaScript Promise Integration (smaller; Chrome 137+)
// instead of Asyncify.
const build = new URLSearchParams(location.search).get('build') === 'jspi' ? 'jspi' : 'asyncify'
let ort: typeof Ort

// Keeps the WebAssembly memories ONNX Runtime creates (threaded builds create theirs in JavaScript), to read how
// far they grow: that is what stays in the page, as WebAssembly memory never shrinks.
const memories: WebAssembly.Memory[] = []
const OriginalMemory = WebAssembly.Memory
const TrackedMemory = function (this: unknown, descriptor: WebAssembly.MemoryDescriptor) {
  const memory = new OriginalMemory(descriptor)
  memories.push(memory)
  return memory
} as unknown as typeof WebAssembly.Memory
TrackedMemory.prototype = OriginalMemory.prototype
WebAssembly.Memory = TrackedMemory
const wasmMemoryMb = () => Math.round(memories.reduce((total, memory) => total + memory.buffer.byteLength, 0) / 1024 / 1024)

async function loadOrt() {
  ort = build === 'jspi' ? await import('onnxruntime-web/jspi') : await import('onnxruntime-web/webgpu')
  ort.env.wasm.wasmPaths = build === 'jspi' ? { wasm: jspiWasm, mjs: jspiModule } : { wasm: asyncifyWasm, mjs: asyncifyModule }
  ort.env.wasm.proxy = false
  if (import.meta.env.DEV) ort.env.wasm.numThreads = 1
  ort.env.logLevel = 'warning'
}

type Provider = 'wasm' | 'webgpu'
type Feeds = Record<string, Ort.Tensor>

interface Model {
  id: string
  url: string
  optional?: boolean
  /** Inputs for one run; `previous` holds the outputs of the model before it with the same provider. */
  feeds(previous: Map<string, Record<string, Plain>>): Feeds
}

interface Plain { data: Float32Array; dims: readonly number[] }

interface Measure {
  model: string
  provider: Provider
  loadMs: number
  firstMs: number
  medianMs: number
  runsMs: number[]
  /** The page's memory after the runs (Chrome, cross-origin isolated only). WebAssembly memory never shrinks. */
  memoryMb?: number
  /** ONNX Runtime's WebAssembly memory after the runs. */
  wasmMb?: number
  /** ONNX Runtime's messages while creating the session: with WebGPU, nodes it leaves on the CPU. */
  notes: string[]
  error?: string
}

const params = new URLSearchParams(location.search)
const RUNS = Number(params.get('runs') ?? 5)
const only = params.get('only')?.split(',')
/** &arena=off: without ONNX Runtime's CPU memory arena and memory pattern, to compare peak memory. */
const arenaOff = params.get('arena') === 'off'
const providers = (params.get('ep')?.split(',') ?? ['wasm', 'webgpu']) as Provider[]

const status = document.querySelector<HTMLParagraphElement>('#status')!
const output = document.querySelector<HTMLDivElement>('#output')!
const logBox = document.querySelector<HTMLPreElement>('#log')!
const log = (line: string) => { logBox.textContent += `${line}\n` }

/** A smooth, garment-like test image: the same pixels for both providers, normalised as the app does. */
function testImage(width: number, height: number): Float32Array {
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d')!
  context.fillStyle = '#e9e4dc'
  context.fillRect(0, 0, width, height)
  context.fillStyle = '#2f4a7a'
  context.beginPath()
  context.moveTo(width * 0.3, height * 0.15)
  context.lineTo(width * 0.7, height * 0.15)
  context.lineTo(width * 0.85, height * 0.35)
  context.lineTo(width * 0.72, height * 0.42)
  context.lineTo(width * 0.7, height * 0.85)
  context.lineTo(width * 0.3, height * 0.85)
  context.lineTo(width * 0.28, height * 0.42)
  context.lineTo(width * 0.15, height * 0.35)
  context.closePath()
  context.fill()
  context.fillStyle = '#111'
  context.font = `${Math.round(height / 12)}px sans-serif`
  context.fillText('100% ALGODÓN · M', width * 0.32, height * 0.6)
  const { data } = context.getImageData(0, 0, width, height)
  const mean = [0.485, 0.456, 0.406]
  const std = [0.229, 0.224, 0.225]
  const pixels = new Float32Array(3 * width * height)
  for (let index = 0; index < width * height; index++) {
    for (let channel = 0; channel < 3; channel++) {
      pixels[channel * width * height + index] = (data[index * 4 + channel]! / 255 - mean[channel]!) / std[channel]!
    }
  }
  return pixels
}

const image = (width: number, height: number) => new ort.Tensor('float32', testImage(width, height), [1, 3, height, width])

const models: Model[] = ([
  { id: 'classifier', url: '/models/vesta/model_quantized.onnx?v=heads-v5', feeds: () => ({ pixel_values: image(224, 224) }) },
  { id: 'ocr-detector', url: '/models/ocr/det.onnx', feeds: () => ({ x: image(640, 640) }) },
  { id: 'ocr-recognizer', url: '/models/ocr/rec.onnx', feeds: () => ({ x: image(320, 48) }) },
  { id: 'sam-encoder', url: '/models/sam/encoder.onnx?v=slimsam-77-q-by-head', feeds: () => ({ pixel_values: image(1024, 1024) }) },
  // Float versions of the same weights (scripts/dequantize-onnx.py into public/models/sam/, never published): only
  // when named in &only=.
  { id: 'sam-encoder-f32', url: '/models/sam/encoder-f32.onnx', optional: true, feeds: () => ({ pixel_values: image(1024, 1024) }) },
  { id: 'sam-encoder-f16', url: '/models/sam/encoder-f16.onnx', optional: true, feeds: () => ({ pixel_values: image(1024, 1024) }) },
  {
    id: 'sam-decoder',
    url: '/models/sam/decoder.onnx?v=slimsam-77-q',
    feeds: (previous) => {
      const encoded = previous.get('sam-encoder')
      if (!encoded) throw new Error('Hace falta medir antes sam-encoder.')
      return {
        input_points: new ort.Tensor('float32', new Float32Array([512, 400, 512, 700]), [1, 1, 2, 2]),
        input_labels: new ort.Tensor('int64', new BigInt64Array([1n, 1n]), [1, 1, 2]),
        image_embeddings: new ort.Tensor('float32', encoded.image_embeddings!.data, encoded.image_embeddings!.dims),
        image_positional_embeddings: new ort.Tensor('float32', encoded.image_positional_embeddings!.data, encoded.image_positional_embeddings!.dims)
      }
    }
  }
] satisfies Model[]).filter((model) => only ? only.includes(model.id) : !model.optional)

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted.length ? sorted[Math.floor(sorted.length / 2)]! : NaN
}

/** Captures what ONNX Runtime writes to the console while `action` runs. */
async function capturingConsole<T>(action: () => Promise<T>): Promise<[T, string[]]> {
  const notes: string[] = []
  const original = { warn: console.warn, log: console.log, error: console.error }
  const keep = (kind: keyof typeof original) => (...args: unknown[]) => {
    notes.push(args.map(String).join(' '))
    original[kind](...args)
  }
  console.warn = keep('warn')
  console.log = keep('log')
  console.error = keep('error')
  try {
    return [await action(), notes]
  } finally {
    Object.assign(console, original)
  }
}

function plainOutputs(outputs: Ort.InferenceSession.OnnxValueMapType): Record<string, Plain> {
  return Object.fromEntries(Object.entries(outputs).map(([name, tensor]) => [name, { data: Float32Array.from(tensor.data as Float32Array), dims: tensor.dims }]))
}

async function measure(model: Model, provider: Provider, previous: Map<string, Record<string, Plain>>): Promise<[Measure, Record<string, Plain> | undefined]> {
  const result: Measure = { model: model.id, provider, loadMs: NaN, firstMs: NaN, medianMs: NaN, runsMs: [], notes: [] }
  let session: Ort.InferenceSession | undefined
  try {
    const file = new Uint8Array(await fetchModelFile(model.url))
    let start = performance.now()
    const [created, notes] = await capturingConsole(() => ort.InferenceSession.create(file, { executionProviders: [provider], ...(arenaOff ? { enableCpuMemArena: false, enableMemPattern: false } : {}) }))
    session = created
    result.loadMs = Math.round(performance.now() - start)
    result.notes = notes
    start = performance.now()
    const first = await session.run(model.feeds(previous))
    result.firstMs = Math.round(performance.now() - start)
    const outputs = plainOutputs(first)
    for (let run = 0; run < RUNS; run++) {
      start = performance.now()
      await session.run(model.feeds(previous))
      result.runsMs.push(Math.round(performance.now() - start))
    }
    result.medianMs = median(result.runsMs)
    result.memoryMb = await pageMemory()
    result.wasmMb = wasmMemoryMb()
    return [result, outputs]
  } catch (error) {
    result.error = error instanceof Error ? error.message : String(error)
    return [result, undefined]
  } finally {
    await session?.release()
  }
}

async function pageMemory(): Promise<number | undefined> {
  const measureMemory = (performance as Performance & { measureUserAgentSpecificMemory?: () => Promise<{ bytes: number }> }).measureUserAgentSpecificMemory
  if (!measureMemory) return undefined
  try {
    return Math.round((await measureMemory.call(performance)).bytes / 1024 / 1024)
  } catch {
    return undefined
  }
}

/** How close two providers' outputs are: largest difference, relative to the largest value, and mask agreement. */
function compare(a: Record<string, Plain>, b: Record<string, Plain>) {
  return Object.fromEntries(Object.keys(a).filter((name) => b[name]).map((name) => {
    const x = a[name]!.data
    const y = b[name]!.data
    let maxDiff = 0
    let maxValue = 0
    let both = 0
    let either = 0
    let argmaxX = 0
    let argmaxY = 0
    for (let index = 0; index < x.length; index++) {
      maxDiff = Math.max(maxDiff, Math.abs(x[index]! - y[index]!))
      maxValue = Math.max(maxValue, Math.abs(x[index]!))
      if (x[index]! > 0 && y[index]! > 0) both++
      if (x[index]! > 0 || y[index]! > 0) either++
      if (x[index]! > x[argmaxX]!) argmaxX = index
      if (y[index]! > y[argmaxY]!) argmaxY = index
    }
    return [name, {
      maxDiff: Number(maxDiff.toPrecision(3)),
      relative: Number((maxDiff / (maxValue || 1)).toPrecision(3)),
      /** For SAM's masks: overlap of the pixels above 0 (the app's threshold). */
      positiveIoU: either ? Number((both / either).toFixed(4)) : 1,
      sameArgmax: argmaxX === argmaxY
    }]
  }))
}

async function adapterInfo() {
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<{ info?: Record<string, string>; features: Set<string> } | null> } }).gpu
  if (!gpu) return { available: false }
  const adapter = await gpu.requestAdapter()
  if (!adapter) return { available: false, reason: 'sin adaptador' }
  return { available: true, vendor: adapter.info?.vendor, architecture: adapter.info?.architecture, description: adapter.info?.description, shaderF16: adapter.features.has('shader-f16') }
}

function render(measures: Measure[], comparisons: Record<string, unknown>) {
  const rows = models.map((model) => {
    const cells = providers.flatMap((provider) => {
      const entry = measures.find((item) => item.model === model.id && item.provider === provider)
      if (!entry) return ['', '', ''] as (string | number)[]
      if (entry.error) return [`error: ${entry.error}`, '', '']
      return [entry.loadMs, entry.firstMs, entry.medianMs]
    })
    return `<tr><td>${model.id}</td>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`
  })
  const header = providers.map((provider) => `<th colspan="3">${provider}</th>`).join('')
  const sub = providers.map(() => '<th>carga ms</th><th>1.ª ms</th><th>mediana ms</th>').join('')
  output.innerHTML = `<table><tr><th rowspan="2">Modelo</th>${header}</tr><tr>${sub}</tr>${rows.join('')}</table><pre>${JSON.stringify(comparisons, null, 2)}</pre>`
}

async function run() {
  status.textContent = 'Midiendo…'
  await loadOrt()
  const gpu = await adapterInfo()
  log(`Build: ${build} · arena: ${arenaOff ? 'off' : 'on'} · WebGPU: ${JSON.stringify(gpu)} · hilos: ${ort.env.wasm.numThreads ?? 'auto'} · aislamiento: ${self.crossOriginIsolated}`)
  const measures: Measure[] = []
  const outputs = new Map<Provider, Map<string, Record<string, Plain>>>(providers.map((provider) => [provider, new Map()]))
  for (const model of models) {
    for (const provider of providers) {
      status.textContent = `Midiendo ${model.id} con ${provider}…`
      const [entry, result] = await measure(model, provider, outputs.get(provider)!)
      measures.push(entry)
      if (result) outputs.get(provider)!.set(model.id, result)
      log(`${model.id} · ${provider}: ${entry.error ?? `carga ${entry.loadMs} ms, 1.ª ${entry.firstMs} ms, mediana ${entry.medianMs} ms, WebAssembly ${entry.wasmMb ?? '?'} MB, página ${entry.memoryMb ?? '?'} MB`}`)
      render(measures, {})
    }
  }
  const comparisons = Object.fromEntries(models.flatMap((model) => {
    const a = outputs.get('wasm')?.get(model.id)
    const b = outputs.get('webgpu')?.get(model.id)
    return a && b ? [[model.id, compare(a, b)]] : []
  }))
  render(measures, comparisons)
  const results = { build, arenaOff, userAgent: navigator.userAgent, gpu, threads: navigator.hardwareConcurrency, crossOriginIsolated: self.crossOriginIsolated, runs: RUNS, measures, comparisons }
  ;(window as unknown as { benchResults: unknown }).benchResults = results
  const link = document.querySelector<HTMLAnchorElement>('#download')!
  link.href = URL.createObjectURL(new Blob([JSON.stringify(results, null, 2)], { type: 'application/json' }))
  link.download = 'webgpu-bench.json'
  link.hidden = false
  status.textContent = 'Hecho.'
}

document.querySelector('#start')!.addEventListener('click', () => void run())
if (params.has('auto')) void run()
