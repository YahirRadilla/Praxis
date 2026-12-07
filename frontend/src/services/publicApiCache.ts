const CACHE_NAME = "praxis-public-api-v1";
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const CACHED_AT_HEADER = "X-Praxis-Cached-At";
/** Upper bound of stored responses; each distinct search or filter adds one. */
export const MAX_CACHED_RESPONSES = 100;

export async function fetchWithPublicCache(
  input: RequestInfo | URL,
  init: RequestInit = {},
  enabled = false,
): Promise<Response> {
  if (!enabled) return fetch(input, init);

  const request = new Request(input, { ...init, credentials: "omit" });
  if (request.method !== "GET" || request.headers.has("Authorization") || !("caches" in globalThis)) {
    return fetch(request);
  }

  let cache: Cache;
  try {
    cache = await caches.open(CACHE_NAME);
  } catch (error) {
    console.warn("No se pudo abrir la caché de datos públicos de Praxis.", error);
    return fetch(request);
  }

  let cachedResponse: Response | undefined;
  try {
    cachedResponse = await cache.match(request);
  } catch (error) {
    console.warn("No se pudo leer la caché de datos públicos de Praxis.", error);
  }

  try {
    const response = await fetch(request);
    if (response.ok) {
      const headers = new Headers(response.headers);
      headers.set(CACHED_AT_HEADER, String(Date.now()));
      try {
        await cache.put(
          request,
          new Response(response.clone().body, {
            status: response.status,
            statusText: response.statusText,
            headers,
          }),
        );
      } catch (error) {
        console.warn("No se pudo guardar la respuesta pública de Praxis en caché.", error);
      }
    }
    return response;
  } catch (networkError) {
    const cachedAt = Number(cachedResponse?.headers.get(CACHED_AT_HEADER));
    const cacheAge = Date.now() - cachedAt;
    if (cachedResponse && Number.isFinite(cachedAt) && cacheAge >= 0 && cacheAge <= CACHE_TTL_MS) {
      return cachedResponse;
    }
    throw networkError;
  }
}

/**
 * Keeps the public cache bounded. Responses older than the 7-day TTL are
 * never served, so they are deleted; then, if more than `maxEntries` remain,
 * the oldest go first. Without this, every distinct search or filter on
 * /explorar would stay stored forever, and a full storage quota can make the
 * browser evict the whole origin, offline drafts included. Never throws.
 */
export async function prunePublicApiCache(
  maxEntries = MAX_CACHED_RESPONSES,
  now = Date.now(),
): Promise<number> {
  if (!("caches" in globalThis)) return 0;
  try {
    const cache = await caches.open(CACHE_NAME);
    const requests = await cache.keys();
    const kept: { request: Request; cachedAt: number }[] = [];
    let removed = 0;

    for (const request of requests) {
      const response = await cache.match(request);
      const cachedAt = Number(response?.headers.get(CACHED_AT_HEADER));
      const age = now - cachedAt;
      if (!Number.isFinite(cachedAt) || age < 0 || age > CACHE_TTL_MS) {
        if (await cache.delete(request)) removed++;
      } else {
        kept.push({ request, cachedAt });
      }
    }

    kept.sort((a, b) => a.cachedAt - b.cachedAt);
    for (const { request } of kept.slice(0, Math.max(0, kept.length - maxEntries))) {
      if (await cache.delete(request)) removed++;
    }
    return removed;
  } catch (error) {
    console.warn("No se pudo limpiar la caché de datos públicos de Praxis.", error);
    return 0;
  }
}
