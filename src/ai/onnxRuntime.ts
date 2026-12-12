import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import wasmModuleUrl from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url'
import { ModelUnreachableError } from './modelErrors'

// Shared by the garment classifier and the text reader: one WebAssembly runtime, one model cache.
const MODEL_CACHE = 'molt-model'
const DOWNLOAD_STALL_TIMEOUT = 30_000
/** With a stored copy of a model's description, the network gets this long before the copy is used. */
const DESCRIPTION_WAIT_WITH_COPY = 3_000
/** Without one, a description of a few KB that has not arrived by then is not going to. */
const DESCRIPTION_WAIT = 20_000

export type Ort = typeof import('onnxruntime-web/wasm')

let ortPromise: Promise<Ort> | undefined

export function loadOrt(): Promise<Ort> {
  ortPromise ??= import('onnxruntime-web/wasm').then((ort) => {
    ort.env.wasm.wasmPaths = { wasm: wasmUrl, mjs: wasmModuleUrl }
    // Inference runs in a worker ONNX Runtime starts itself, so analysing photos never freezes the interface
    // (measured: 3 photos blocked the page 3.2 s on the main thread, 0 s with the worker).
    ort.env.wasm.proxy = true
    // With cross-origin isolation (vite.config.ts, public/_headers, src/sw.ts) it also uses several threads: 4 halve
    // the OCR detector's time. Except in the dev server, where thread workers never start; one thread there.
    if (import.meta.env.DEV) ort.env.wasm.numThreads = 1
    // The OCR export has unused constants that ONNX Runtime reports as warnings on every load.
    ort.env.logLevel = 'error'
    return ort
  }).catch((error: unknown) => {
    ortPromise = undefined
    throw error
  })
  return ortPromise
}

async function openCache(): Promise<Cache | undefined> {
  return typeof caches === 'undefined' ? undefined : caches.open(MODEL_CACHE).catch(() => undefined)
}

/** Model files are cached by URL (include a version in it), so they work offline after the first download. */
export async function fetchModelFile(url: string): Promise<ArrayBuffer> {
  const cache = await openCache()
  const cached = await cache?.match(url)
  if (cached) return cached.arrayBuffer()
  const model = await download(url)
  if (cache) {
    await cache.put(url, new Response(model.slice(0))).catch(() => undefined)
    await forgetOlderVersions(cache, url)
  }
  return model
}

/** A new version of a model (another ?v= on the same path) makes the previous ones useless: tens of MB each. */
async function forgetOlderVersions(cache: Cache, url: string): Promise<void> {
  try {
    const current = new URL(url, location.href)
    for (const request of await cache.keys()) {
      const stored = new URL(request.url)
      if (stored.origin === current.origin && stored.pathname === current.pathname && stored.search !== current.search) {
        await cache.delete(request)
      }
    }
  } catch {
    // Only tidying: the model is already stored.
  }
}

/** Without an overall limit, as a slow connection may need minutes: it only gives up when bytes stop arriving. */
async function download(url: string): Promise<ArrayBuffer> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const keepAlive = () => {
    clearTimeout(timer)
    timer = setTimeout(() => controller.abort(), DOWNLOAD_STALL_TIMEOUT)
  }
  let response: Response
  try {
    keepAlive()
    response = await fetch(url, { signal: controller.signal })
  } catch {
    // Not a byte arrived: the server is out of reach (no connection, or blocked).
    clearTimeout(timer)
    throw new ModelUnreachableError()
  }
  try {
    if (!response.ok) throw new Error(`No se pudo descargar el modelo (${response.status}).`)
    if (!response.body) return await response.arrayBuffer()
    const chunks: Uint8Array[] = []
    const reader = response.body.getReader()
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      keepAlive()
      chunks.push(part.value)
    }
    const model = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0))
    let offset = 0
    for (const chunk of chunks) {
      model.set(chunk, offset)
      offset += chunk.length
    }
    return model.buffer
  } catch (error) {
    if (controller.signal.aborted) throw new Error('La descarga del modelo se ha parado. Comprueba la conexión e inténtalo de nuevo.')
    throw error
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Small descriptions are fetched fresh when possible, so a new export is noticed; the cache covers offline use. With a
 * stored copy the network is not waited for long: a blocked server may leave the request hanging instead of failing,
 * and the analysis would wait with it.
 */
export async function fetchDescription<T>(url: string): Promise<T> {
  const cache = await openCache()
  const stored = await cache?.match(url)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), stored ? DESCRIPTION_WAIT_WITH_COPY : DESCRIPTION_WAIT)
  let response: Response | undefined
  let unreachable = false
  try {
    response = await fetch(url, { cache: 'no-cache', signal: controller.signal })
    if (response.ok) await cache?.put(url, response.clone()).catch(() => undefined)
  } catch {
    response = undefined
    unreachable = true
  } finally {
    clearTimeout(timer)
  }
  if (!response?.ok) response = stored
  if (!response?.ok) throw unreachable ? new ModelUnreachableError() : new Error('No se pudo cargar la descripción del modelo.')
  return response.json() as Promise<T>
}
