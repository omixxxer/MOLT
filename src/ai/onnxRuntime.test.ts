import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchModelFile } from './onnxRuntime'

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
})
