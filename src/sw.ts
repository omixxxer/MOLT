import { clientsClaim } from 'workbox-core'
import { ExpirationPlugin } from 'workbox-expiration'
import { addPlugins, cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { CacheFirst } from 'workbox-strategies'
import { keepSharedPhotos, SHARE_ACTION, SHARED_PARAM } from './sharedPhotos'

// The app's service worker (offline use). Besides precaching the app, it adds the cross-origin isolation headers
// to every response it serves from its caches: without them a cached page or script loses the isolation the
// server gives, and ONNX Runtime can no longer start its threads (its worker is refused).

declare const self: {
  __WB_MANIFEST: Array<string | { url: string; revision: string | null }>
  skipWaiting(): Promise<void>
  addEventListener(type: 'message', listener: (event: MessageEvent) => void): void
}

const isolation = {
  handlerWillRespond: async ({ response }: { response: Response }) => {
    if (!response || response.status === 0 || response.type === 'opaque') return response
    const headers = new Headers(response.headers)
    headers.set('Cross-Origin-Opener-Policy', 'same-origin')
    headers.set('Cross-Origin-Embedder-Policy', 'require-corp')
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
  }
}

// A new version waits for «Actualizar» (src/appUpdate.ts), or for every window of the app to be closed.
self.addEventListener('message', (event) => {
  if ((event.data as { type?: string } | null)?.type === 'SKIP_WAITING') void self.skipWaiting()
})
clientsClaim()

addPlugins([isolation])
precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()

// The app shell for every page, except those that must load themselves: the Google sign-in return page and the
// privacy policy (Google's consent screen links to it).
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html'), { denylist: [/^\/oauth\//, /^\/privacidad/] }))

// ONNX Runtime's and MediaPipe's WebAssembly and their loaders, kept once downloaded (not precached: most visits
// never analyse a photo).
registerRoute(
  ({ url }) => /\.(?:wasm|mjs)$/.test(url.pathname) || /\/vision_wasm_internal-[\w-]+\.js$/.test(url.pathname),
  new CacheFirst({
    cacheName: 'molt-inference-runtime',
    plugins: [new ExpirationPlugin({ maxEntries: 6, maxAgeSeconds: 60 * 60 * 24 * 365 }), isolation]
  })
)

// «Compartir → Molt» (manifest share_target): the system posts the shared photos here. They are kept in a cache and the
// app opens to take them (src/sharedPhotos.ts); 303, so the app's page is loaded with GET.
registerRoute(
  ({ url }) => url.pathname === SHARE_ACTION,
  async ({ request }) => {
    const count = await keepSharedPhotos(await request.formData()).catch(() => 0)
    return Response.redirect(`/?${SHARED_PARAM}=${count}`, 303)
  },
  'POST'
)
