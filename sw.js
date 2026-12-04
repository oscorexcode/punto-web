// Para instalar Punto. como app (Android, Chrome, Edge) y abrir aunque no haya
// internet. Siempre pide primero lo más nuevo; sin conexión, usa la última copia.
// Los datos (iCloud, Supabase) nunca pasan por aquí: solo los archivos de la página.

const CACHE = "punto-v2";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      // Un segundo intento si la red falla de golpe: sin él, un archivo que no
      // llega deja la página en blanco.
      // «no-cache»: siempre se confirma con el servidor que el archivo sea el más
      // nuevo (si no, el navegador mezcla archivos de dos versiones).
      const fresh = request.mode === "navigate" ? request : new Request(request, { cache: "no-cache" });
      const response = await fetch(fresh).catch(() => fetch(fresh));
      if (response.ok) cache.put(request, response.clone());
      return response;
    } catch (error) {
      const cached = await cache.match(request, { ignoreSearch: request.mode === "navigate" });
      if (cached) return cached;
      throw error;
    }
  })());
});

// Al tocar un aviso: vuelve a la pestaña de Punto. (o abre una).
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true })
      .then((list) => (list[0] ? list[0].focus() : self.clients.openWindow("./"))),
  );
});
