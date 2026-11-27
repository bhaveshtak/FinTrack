const CACHE_NAME = "fintrack-pwa-v2";
const ASSETS = [
    "./",
    "./index.html",
    "./style.css",
    "./script.js",
    "./supabase-config.js",
    "./manifest.json",
    "./icons/icon-192.png",
    "./icons/icon-512.png"
];

self.addEventListener("install", event => {
    event.waitUntil(
        caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS))
    );
    self.skipWaiting();
});

self.addEventListener("activate", event => {
    event.waitUntil(
        caches.keys().then(keys =>
            Promise.all(
                keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))
            )
        )
    );
    self.clients.claim();
});

self.addEventListener("fetch", event => {
    const url = new URL(event.request.url);

    // Network-only for API and Supabase requests
    if (url.pathname.startsWith("/api/") || url.hostname.includes("supabase")) {
        return;
    }

    event.respondWith(
        fetch(event.request)
            .then(response => {
                if (event.request.method === "GET" && response.status === 200) {
                    const copy = response.clone();
                    caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
                }
                return response;
            })
            .catch(() => caches.match(event.request))
    );
});
