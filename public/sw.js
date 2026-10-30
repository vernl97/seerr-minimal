/* eslint-disable no-undef */
// Earlier builds registered a service worker for push notifications and an
// offline page. This replacement removes it from browsers that still have it.
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      await caches.delete('offline');
      await self.registration.unregister();
    })()
  );
});
