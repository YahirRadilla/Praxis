import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CHUNK_RELOAD_KEY,
  handleChunkLoadError,
  isReloadingForNewVersion,
  resetChunkReloadState,
} from "./chunkReload";

describe("handleChunkLoadError", () => {
  beforeEach(() => {
    sessionStorage.clear();
    resetChunkReloadState();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("reloads once when a page chunk fails to load", () => {
    const reload = vi.fn();

    expect(handleChunkLoadError(reload)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(isReloadingForNewVersion()).toBe(true);
    expect(sessionStorage.getItem(CHUNK_RELOAD_KEY)).not.toBeNull();

    // A second failure before the reload finishes doesn't reload again.
    expect(handleChunkLoadError(reload)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("doesn't reload again right after a reload, to avoid a loop", () => {
    sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now() - 2_000));
    const reload = vi.fn();

    expect(handleChunkLoadError(reload)).toBe(false);
    expect(reload).not.toHaveBeenCalled();
    expect(isReloadingForNewVersion()).toBe(false);
  });

  it("reloads again once the previous reload is old enough", () => {
    sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now() - 60_000));
    const reload = vi.fn();

    expect(handleChunkLoadError(reload)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("doesn't reload while offline", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const reload = vi.fn();

    expect(handleChunkLoadError(reload)).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});
