const CACHE_NAME = "praxis-public-api-v1";
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const CACHED_AT_HEADER = "X-Praxis-Cached-At";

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
