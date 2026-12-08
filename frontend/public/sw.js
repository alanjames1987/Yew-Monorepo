// Makes Yew Search installable as an app (Chrome on Android adds it to the
// app drawer). It caches nothing: every request goes to the network as if
// this file weren't here, so a deploy is never hidden behind a stale copy.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) =>
  event.waitUntil(self.clients.claim()),
);
self.addEventListener('fetch', (event) => {
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request));
  }
});
