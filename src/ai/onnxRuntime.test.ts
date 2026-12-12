import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchDescription, fetchModelFile } from './onnxRuntime'
import { isModelUnreachable, ModelUnreachableError } from './modelErrors'

/** Just enough of Cache Storage: one cache, keyed by absolute URL. */
function fakeCaches() {
  const entries = new Map<string, Response>()
  const absolute = (request: RequestInfo | URL) => new URL(request instanceof Request ? request.url : String(request), location.href).href
  const cache = {
    match: async (request: RequestInfo | URL) => entries.get(absolute(request))?.clone(),
    put: async (request: RequestInfo | URL, response: Response) => { entries.set(absolute(request), response) },
    keys: async () => [...entries.keys()].map((url) => new Request(url)),
    delete: async (request: RequestInfo | URL) => entries.delete(absolute(request))
  }
  vi.stubGlobal('caches', { open: async () => cache })
  return entries
}

describe('fetchModelFile', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('keeps one version of each model in the cache', async () => {
    const entries = fakeCaches()
    const fetchMock = vi.fn(async () => new Response(new Uint8Array([1, 2, 3])))
    vi.stubGlobal('fetch', fetchMock)

    await fetchModelFile('/models/sam/encoder.onnx?v=old')
    await fetchModelFile('/models/sam/decoder.onnx?v=old')
    await fetchModelFile('/models/sam/encoder.onnx?v=new')

    const paths = [...entries.keys()].map((url) => new URL(url).pathname + new URL(url).search).sort()
    expect(paths).toEqual(['/models/sam/decoder.onnx?v=old', '/models/sam/encoder.onnx?v=new'])
  })

  it('reads a cached model without downloading it again', async () => {
    fakeCaches()
    const fetchMock = vi.fn(async () => new Response(new Uint8Array([4, 5])))
    vi.stubGlobal('fetch', fetchMock)

    await fetchModelFile('/models/ocr/det.onnx')
    const again = await fetchModelFile('/models/ocr/det.onnx')

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect([...new Uint8Array(again)]).toEqual([4, 5])
  })

  it('says the server is out of reach when a model was never downloaded and nothing arrives', async () => {
    fakeCaches()
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(fetchModelFile('/models/ocr/rec.onnx')).rejects.toBeInstanceOf(ModelUnreachableError)
  })

  it('keeps working from the cache when the server is out of reach', async () => {
    fakeCaches()
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array([7]))))
    await fetchModelFile('/models/ocr/rec.onnx')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    expect([...new Uint8Array(await fetchModelFile('/models/ocr/rec.onnx'))]).toEqual([7])
  })
})

describe('fetchDescription', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  /** A request that never answers, as a blocked server may leave it, until it is given up. */
  const hanging = vi.fn((_url: string, init?: RequestInit) => new Promise<Response>((_, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
  }))

  it('prefers a fresh description and keeps it for later', async () => {
    const entries = fakeCaches()
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ name: 'new' })))
    expect(await fetchDescription('/models/vesta/vesta-model.json')).toEqual({ name: 'new' })
    expect(entries.size).toBe(1)
  })

  it('with a stored copy, waits for the network a few seconds only', async () => {
    fakeCaches()
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ name: 'stored' })))
    await fetchDescription('/models/vesta/vesta-model.json')

    vi.useFakeTimers()
    vi.stubGlobal('fetch', hanging)
    const description = fetchDescription('/models/vesta/vesta-model.json')
    await vi.advanceTimersByTimeAsync(3_000)
    expect(await description).toEqual({ name: 'stored' })
  })

  it('without a stored copy, says the server is out of reach once it has waited long enough', async () => {
    fakeCaches()
    vi.useFakeTimers()
    vi.stubGlobal('fetch', hanging)
    const description = fetchDescription('/models/ocr/ocr-model.json')
    const failure = expect(description).rejects.toSatisfy(isModelUnreachable)
    await vi.advanceTimersByTimeAsync(3_000)
    await vi.advanceTimersByTimeAsync(17_000)
    await failure
  })
})
