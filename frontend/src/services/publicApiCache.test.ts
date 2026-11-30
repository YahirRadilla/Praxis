import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchWithPublicCache } from "./publicApiCache";

describe("fetchWithPublicCache", () => {
  const cache = {
    match: vi.fn(),
    put: vi.fn(),
  };
  const openCache = vi.fn();

  beforeEach(() => {
    cache.match.mockReset().mockResolvedValue(undefined);
    cache.put.mockReset().mockResolvedValue(undefined);
    openCache.mockReset().mockResolvedValue(cache);
    vi.stubGlobal("caches", { open: openCache });
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("uses network-first and stores successful public GET responses", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify([{ id: 1 }]), { status: 200 }));

    const response = await fetchWithPublicCache("https://api.example.test/api/challenges", {}, true);

    await expect(response.json()).resolves.toEqual([{ id: 1 }]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(cache.put).toHaveBeenCalledTimes(1);
    expect((vi.mocked(fetch).mock.calls[0][0] as Request).credentials).toBe("omit");
    const cachedResponse = cache.put.mock.calls[0][1] as Response;
    expect(cachedResponse.headers.get("X-Praxis-Cached-At")).toMatch(/^\d+$/);
  });

  it("falls back to a recent cached response when the network fails", async () => {
    const cachedResponse = new Response(JSON.stringify([{ id: 2 }]), {
      status: 200,
      headers: { "X-Praxis-Cached-At": String(Date.now()) },
    });
    cache.match.mockResolvedValue(cachedResponse);
    vi.mocked(fetch).mockRejectedValue(new TypeError("offline"));

    const response = await fetchWithPublicCache("https://api.example.test/api/challenges", {}, true);

    await expect(response.json()).resolves.toEqual([{ id: 2 }]);
  });

  it("does not use Cache API for requests carrying an authorization header", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response("[]", { status: 200 }));

    await fetchWithPublicCache(
      "https://api.example.test/api/feed",
      { headers: { Authorization: "Bearer private-token" } },
      true,
    );

    expect(openCache).not.toHaveBeenCalled();
    expect(cache.put).not.toHaveBeenCalled();
  });

  it("does not return a cached response older than seven days", async () => {
    const cachedResponse = new Response("[]", {
      status: 200,
      headers: { "X-Praxis-Cached-At": String(Date.now() - 8 * 24 * 60 * 60 * 1000) },
    });
    cache.match.mockResolvedValue(cachedResponse);
    const networkError = new TypeError("offline");
    vi.mocked(fetch).mockRejectedValue(networkError);

    await expect(
      fetchWithPublicCache("https://api.example.test/api/challenges", {}, true),
    ).rejects.toBe(networkError);
  });
});
