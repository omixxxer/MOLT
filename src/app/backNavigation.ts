import { useEffect, useLayoutEffect, useRef } from 'react'

/**
 * The browser's Back (a gesture on a phone) inside Molt. Each page visited and each layer opened over one (a garment's
 * detail, a dialog, a trip, a step of the wizard) has an entry in the browser's history. Back closes the top layer, or
 * returns to the page before. A layer closed any other way leaves its entry behind: it is used again by what opens
 * next, or passed over by Back, as it would change nothing.
 */
interface Entry {
  n: number
  page: string
  layer: boolean
}

const layers = new Map<number, () => void>()
let current: Entry = { n: 0, page: '', layer: false }

function write(entry: Entry, how: 'push' | 'replace', hash?: string) {
  current = entry
  window.history[how === 'push' ? 'pushState' : 'replaceState']({ molt: entry }, '', hash)
}

function storedEntry(): Entry | undefined {
  const entry = (window.history.state as { molt?: Entry } | null)?.molt
  return typeof entry?.n === 'number' && typeof entry.page === 'string' ? entry : undefined
}

interface PageHistoryOptions<Page extends string> {
  page: Page
  hashes: Record<Page, string>
  onPage: (page: Page) => void
  /** Pages that are not gone back to: what follows takes their place. */
  passing: (page: Page) => boolean
}

export function pageFromHash<Page extends string>(hashes: Record<Page, string>, hash = window.location.hash): Page | undefined {
  return (Object.keys(hashes) as Page[]).find((page) => hashes[page] === hash)
}

/** Keeps the address and the history with the page on screen. Once, in the app. */
export function usePageHistory<Page extends string>(options: PageHistoryOptions<Page>) {
  const latest = useRef(options)
  latest.current = options
  const started = useRef(false)
  const { page } = options

  useLayoutEffect(() => {
    const { hashes, passing } = latest.current
    if (!started.current) {
      started.current = true
      write({ n: storedEntry()?.n ?? 0, page, layer: false }, 'replace', hashes[page])
    } else if (page !== current.page) {
      // Over an open layer (the tour changes the page under itself) the entry stays the layer's.
      const open = current.layer && layers.has(current.n)
      const replace = open || current.layer || passing(current.page as Page)
      write({ n: replace ? current.n : current.n + 1, page, layer: open }, replace ? 'replace' : 'push', hashes[page])
    }
  }, [page])

  useEffect(() => {
    function onPopState() {
      const { hashes, onPage, page: shown } = latest.current
      const previous = current
      const stored = storedEntry()
      if (stored) current = stored
      // An address written by hand: a page like any other.
      else write({ n: previous.n + 1, page: pageFromHash(hashes) ?? shown, layer: false }, 'replace')
      const open = [...layers.keys()].filter((n) => n > current.n).sort((a, b) => b - a)
      for (const n of open) {
        const close = layers.get(n)
        layers.delete(n)
        close?.()
      }
      const next = current.page as Page
      if (next !== shown && next in hashes) onPage(next)
      else if (!open.length && current.n < previous.n) window.history.back()
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])
}

/** While `active`, Back calls `onBack` (which must close it) instead of leaving the page. */
export function useBackLayer(active: boolean, onBack: () => void) {
  const latest = useRef(onBack)
  latest.current = onBack
  const entry = useRef<number | undefined>(undefined)

  useEffect(() => {
    if (!active) return
    const reuse = current.layer && !layers.has(current.n)
    const n = reuse ? current.n : current.n + 1
    write({ n, page: current.page, layer: true }, reuse ? 'replace' : 'push')
    layers.set(n, () => latest.current())
    entry.current = n
  }, [active])

  // Before the page's own effect: going to another page takes the entry of a layer closed with it.
  useLayoutEffect(() => () => {
    if (entry.current !== undefined) layers.delete(entry.current)
    entry.current = undefined
  }, [active])
}
