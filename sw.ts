/// <reference lib="webworker" />

const CACHE_NAME = 'chreol-change-v3';
// Fichiers réellement servis en production (chemins relatifs : compatibles GitHub Pages / Vercel)
const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './africa.html',
  './services.html',
  './commande.html',
  './manifest.json',
  './icons/icon-192x192.png',
  './icons/icon-512x512.png',
];

// Installation : précache tolérant (un fichier manquant ne casse pas l'installation)
self.addEventListener('install', (event: ExtendableEvent) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(ASSETS_TO_CACHE.map((asset) => cache.add(asset)))
    )
  );
  self.skipWaiting();
});

// Activation : nettoyage des anciens caches
self.addEventListener('activate', (event: ExtendableEvent) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

// Fetch : stratégie Cache-First pour assets, Network-First pour API
self.addEventListener('fetch', (event: FetchEvent) => {
  const { request } = event;
  const url = new URL(request.url);

  // Assets statiques hashés : Cache First + mise en cache au premier accès
  if (request.destination === 'image' ||
      url.pathname.endsWith('.css') ||
      url.pathname.endsWith('.js')) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const fresh = fetch(request)
          .then((response) => {
            if (response.ok) {
              const clone = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
            }
            return response;
          })
          .catch(() => cached);
        return cached || fresh;
      })
    );
    return;
  }

  // Navigation : Network First avec fallback cache
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match(request).then((c) => c || caches.match('./index.html')))
    );
    return;
  }

  // Autres requêtes : Network First
  event.respondWith(
    fetch(request)
      .then((response) => {
        // Cache les réponses réussies
        if (response.ok) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return response;
      })
      .catch(() => caches.match(request))
  );
});

// Background sync pour envoi WhatsApp hors-ligne (optionnel avancé)
self.addEventListener('sync', (event: SyncEvent) => {
  if (event.tag === 'send-whatsapp') {
    event.waitUntil(
      // Logique d'envoi différé quand la connexion revient
      console.log('🔄 Sync WhatsApp en attente de connexion...')
    );
  }
});