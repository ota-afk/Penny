// Minimal service worker so Chrome offers "Install app" (start_url /tablet).
// It caches nothing: the tablet always needs live data, and a stale app would break the demo.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', () => {})
