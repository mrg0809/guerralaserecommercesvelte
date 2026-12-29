/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />

import { build, files, version } from '$service-worker';

const sw = self as unknown as ServiceWorkerGlobalScope;

const SHELL_CACHE = `gl-app-shell-${version}`;
const API_CACHE = 'gl-app-api-v2';
const IMAGE_CACHE = 'gl-app-images-v1';
const MAX_IMAGE_ENTRIES = 150;

// Solo pre-cachear los assets del bundle SvelteKit y los archivos ligeros de la PWA
const PWA_STATIC_ALLOWLIST = new Set([
	'/manifest-app.json',
	'/favicon.png',
	'/logolaserblanco.png',
	'/icons/app-192.png',
	'/icons/app-512.png'
]);

const PRECACHE_ASSETS = [
	...build,
	...files.filter((f) => PWA_STATIC_ALLOWLIST.has(f))
];

sw.addEventListener('install', (event) => {
	event.waitUntil(
		caches
			.open(SHELL_CACHE)
			.then((cache) => cache.addAll(PRECACHE_ASSETS))
			.then(() => sw.skipWaiting())
	);
});

sw.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			const keys = await caches.keys();
			await Promise.all(
				keys.map((key) => {
					if (
						(key.startsWith('gl-app-shell-') && key !== SHELL_CACHE) ||
						(key.startsWith('gl-app-api-') && key !== API_CACHE)
					) {
						return caches.delete(key);
					}
					return Promise.resolve();
				})
			);
			await sw.clients.claim();
		})()
	);
});

sw.addEventListener('message', (event) => {
	if (event.data?.type === 'SKIP_WAITING') {
		void sw.skipWaiting();
	}
	if (event.data?.type === 'CLEAR_INTERNAL_CACHE') {
		event.waitUntil(caches.delete(API_CACHE));
	}
});

async function trimCache(cacheName: string, maxEntries: number) {
	const cache = await caches.open(cacheName);
	const keys = await cache.keys();
	if (keys.length <= maxEntries) return;
	const overflow = keys.length - maxEntries;
	await Promise.all(keys.slice(0, overflow).map((req) => cache.delete(req)));
}

function isBypassedUrl(url: URL): boolean {
	if (url.pathname.startsWith('/admin')) return true;
	if (url.pathname.startsWith('/checkout')) return true;
	if (url.pathname.startsWith('/carrito')) return true;
	if (url.pathname.startsWith('/api/stripe')) return true;
	if (url.pathname.startsWith('/api/auth')) return true;
	if (url.hostname.endsWith('.supabase.co') && url.pathname.includes('/auth/')) return true;
	return false;
}

sw.addEventListener('fetch', (event) => {
	const { request } = event;
	if (request.method !== 'GET') return;

	const url = new URL(request.url);
	if (isBypassedUrl(url)) return;

	const isSameOrigin = url.origin === sw.location.origin;

	// 1. Assets pre-cacheados del App Shell -> Cache-First
	if (isSameOrigin && PRECACHE_ASSETS.includes(url.pathname)) {
		event.respondWith(
			caches.match(request).then((cached) => cached || fetch(request))
		);
		return;
	}

	// 2. API interna de lectura de equipos -> Stale-While-Revalidate (clave por pathname sin headers)
	if (isSameOrigin && url.pathname.startsWith('/api/catalogo-interno/equipos')) {
		const cacheKey = new Request(url.origin + url.pathname + url.search, { method: 'GET' });
		event.respondWith(
			(async () => {
				const cache = await caches.open(API_CACHE);
				const cached = await cache.match(cacheKey);

				const networkPromise = fetch(request)
					.then((response) => {
						if (response.ok) {
							void cache.put(cacheKey, response.clone());
						}
						return response;
					})
					.catch(() => null);

				if (cached) {
					event.waitUntil(networkPromise);
					return cached;
				}

				const networkResponse = await networkPromise;
				if (networkResponse) return networkResponse;

				return new Response(
					JSON.stringify({
						success: false,
						offline: true,
						error: 'Sin conexión y sin datos guardados en caché para esta consulta.'
					}),
					{
						status: 503,
						headers: { 'Content-Type': 'application/json' }
					}
				);
			})()
		);
		return;
	}

	// 3. Navegación dentro de /app -> Network-First con fallback a caché /app
	if (isSameOrigin && request.mode === 'navigate' && url.pathname.startsWith('/app')) {
		event.respondWith(
			(async () => {
				const cache = await caches.open(SHELL_CACHE);
				try {
					const response = await fetch(request);
					if (response.ok) {
						void cache.put(request, response.clone());
					}
					return response;
				} catch {
					return (
						(await cache.match(request)) ||
						(await cache.match('/app')) ||
						new Response(
							'<!doctype html><html lang="es"><body style="background:#09090b;color:#f4f4f5;font-family:sans-serif;padding:2rem;"><h2>Sin conexión</h2><p>Conéctate brevemente para sincronizar el catálogo interno.</p></body></html>',
							{ status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
						)
					);
				}
			})()
		);
		return;
	}

	// 4. Imágenes de ImageKit -> Cache-First con límite LRU
	if (url.hostname === 'ik.imagekit.io' && url.pathname.startsWith('/oljeu5ae7y/')) {
		event.respondWith(
			(async () => {
				const cache = await caches.open(IMAGE_CACHE);
				const cached = await cache.match(request);
				if (cached) return cached;

				try {
					const response = await fetch(request);
					if (response.ok || response.type === 'opaque') {
						void cache.put(request, response.clone()).then(() => trimCache(IMAGE_CACHE, MAX_IMAGE_ENTRIES));
					}
					return response;
				} catch {
					return new Response('', { status: 504 });
				}
			})()
		);
	}
});
