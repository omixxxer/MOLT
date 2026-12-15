import { useSyncExternalStore } from 'react'

// New versions of the app. An installed app is resumed far more often than loaded, so a new version is also looked
// for when it comes back to the foreground or the connection returns. It waits (src/sw.ts) until the user asks for it
// or every window of the app is closed: the page is never reloaded under a garment half filled in.

/** Coming back to the app again and again does not ask the server each time. */
const CHECK_EVERY = 60_000

let registration: ServiceWorkerRegistration | undefined
let available = false
let unsaved = false
let lastCheck = 0
let updating = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((listener) => listener())

function setAvailable() {
  if (available) return
  available = true
  emit()
}

/** Work kept only in memory (a batch under review), which reloading would lose: the notice waits for it. */
export function setUnsavedWork(value: boolean) {
  if (unsaved === value) return
  unsaved = value
  emit()
}

export function useUpdateAvailable(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    () => available && !unsaved
  )
}

function check() {
  const now = Date.now()
  if (!registration || document.visibilityState !== 'visible' || navigator.onLine === false || now - lastCheck < CHECK_EVERY) return
  lastCheck = now
  // Offline, or the server out of reach: it is tried again later.
  registration.update().catch(() => undefined)
}

export async function registerApp(url = '/sw.js') {
  const container = navigator.serviceWorker
  if (!container) return
  // On the first visit the worker takes the page for the first time: that is not an update.
  let controlled = Boolean(container.controller)
  container.addEventListener('controllerchange', () => {
    if (updating) window.location.reload()
    // Another window updated the app: this one reloads when the user asks.
    else if (controlled) setAvailable()
    controlled = true
  })
  try {
    registration = await container.register(url)
  } catch (error) {
    console.warn('No se pudo preparar el uso sin conexión:', error)
    return
  }
  const found = registration
  lastCheck = Date.now()
  const watch = (worker: ServiceWorker | null) => worker?.addEventListener('statechange', () => {
    if (worker.state === 'installed' && container.controller) setAvailable()
  })
  if (found.waiting && container.controller) setAvailable()
  watch(found.installing)
  found.addEventListener('updatefound', () => watch(found.installing))
  document.addEventListener('visibilitychange', check)
  window.addEventListener('online', check)
}

/**
 * «Buscar actualización» in Ajustes: asks the server now, without waiting the usual minute. 'found' while the new
 * version downloads (the notice comes once it is ready), 'current' if there is none, 'unavailable' without a service
 * worker (the development server, or a browser that has none).
 */
export async function checkForUpdate(): Promise<'found' | 'current' | 'unavailable'> {
  if (!registration) return 'unavailable'
  if (available) return 'found'
  lastCheck = Date.now()
  await registration.update()
  return registration.installing || registration.waiting ? 'found' : 'current'
}

/** Loads the new version. Only from the notice: it reloads the page. */
export function applyUpdate() {
  const waiting = registration?.waiting
  if (!waiting) {
    window.location.reload()
    return
  }
  updating = true
  waiting.postMessage({ type: 'SKIP_WAITING' })
}
