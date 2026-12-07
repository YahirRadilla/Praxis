import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import type { RegisterSWOptions } from "vite-plugin-pwa/types";

const { mocks } = vi.hoisted(() => ({
  mocks: {
    needRefresh: false,
    setNeedRefresh: vi.fn(),
    updateServiceWorker: vi.fn(),
    options: null as RegisterSWOptions | null,
    toast: vi.fn(),
  },
}));

vi.mock("virtual:pwa-register/react", () => ({
  useRegisterSW: (options: RegisterSWOptions) => {
    mocks.options = options;
    return {
      needRefresh: [mocks.needRefresh, mocks.setNeedRefresh],
      offlineReady: [false, vi.fn()],
      updateServiceWorker: mocks.updateServiceWorker,
    };
  },
}));

vi.mock("sonner", () => ({ toast: mocks.toast }));

import UpdatePrompt, {
  applyUpdate,
  resetUpdateChecks,
  scheduleUpdateChecks,
  UPDATE_CHECK_INTERVAL_MS,
  UPDATE_TOAST_ID,
} from "./UpdatePrompt";

type ToastOptions = {
  id: string;
  action: { label: string; onClick: () => void };
  cancel: { label: string; onClick: () => void };
};

describe("UpdatePrompt", () => {
  beforeEach(() => {
    mocks.needRefresh = false;
    mocks.options = null;
    mocks.setNeedRefresh.mockReset();
    mocks.updateServiceWorker.mockReset().mockResolvedValue(undefined);
    mocks.toast.mockReset();
  });

  it("registers the Service Worker after page load and shows nothing while up to date", () => {
    render(<UpdatePrompt />);

    expect(mocks.options?.immediate).toBe(false);
    expect(mocks.toast).not.toHaveBeenCalled();
  });

  it("offers to update when a new version is waiting, and only updates when asked", () => {
    mocks.needRefresh = true;
    render(<UpdatePrompt />);

    expect(mocks.toast).toHaveBeenCalledTimes(1);
    const [title, options] = mocks.toast.mock.calls[0] as [string, ToastOptions];
    expect(title).toBe("Hay una versión nueva de Praxis");
    expect(options.id).toBe(UPDATE_TOAST_ID);
    expect(mocks.updateServiceWorker).not.toHaveBeenCalled();

    expect(options.action.label).toBe("Actualizar");
    options.action.onClick();
    expect(mocks.updateServiceWorker).toHaveBeenCalledWith(true);
  });

  it("reloads once when the new version takes control, and on the library's signal", () => {
    const reload = vi.fn();
    vi.spyOn(window, "location", "get").mockReturnValue({ ...window.location, reload });
    const serviceWorker = new EventTarget();
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: serviceWorker });

    try {
      void applyUpdate(mocks.updateServiceWorker);
      expect(mocks.updateServiceWorker).toHaveBeenCalledWith(true);
      expect(reload).not.toHaveBeenCalled();

      serviceWorker.dispatchEvent(new Event("controllerchange"));
      render(<UpdatePrompt />);
      mocks.options?.onNeedReload?.();
      expect(reload).toHaveBeenCalledTimes(1);
    } finally {
      delete (navigator as { serviceWorker?: unknown }).serviceWorker;
      resetUpdateChecks();
      vi.restoreAllMocks();
    }
  });

  it("can be postponed without updating", () => {
    mocks.needRefresh = true;
    render(<UpdatePrompt />);

    const [, options] = mocks.toast.mock.calls[0] as [string, ToastOptions];
    expect(options.cancel.label).toBe("Más tarde");
    options.cancel.onClick();
    expect(mocks.setNeedRefresh).toHaveBeenCalledWith(false);
    expect(mocks.updateServiceWorker).not.toHaveBeenCalled();
  });
});

describe("scheduleUpdateChecks", () => {
  beforeEach(() => {
    resetUpdateChecks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    resetUpdateChecks();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function fakeRegistration() {
    return { installing: null, update: vi.fn().mockResolvedValue(undefined) } as unknown as ServiceWorkerRegistration & {
      update: ReturnType<typeof vi.fn>;
    };
  }

  it("looks for a new version every hour", () => {
    const registration = fakeRegistration();
    scheduleUpdateChecks(registration);

    expect(registration.update).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS);
    });
    expect(registration.update).toHaveBeenCalledTimes(1);
  });

  it("skips the check while offline", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const registration = fakeRegistration();
    scheduleUpdateChecks(registration);

    act(() => {
      vi.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS);
    });
    expect(registration.update).not.toHaveBeenCalled();
  });

  it("checks when the person returns to the tab, at most every few minutes", () => {
    const registration = fakeRegistration();
    scheduleUpdateChecks(registration);
    const returnToTab = () => document.dispatchEvent(new Event("visibilitychange"));

    returnToTab();
    expect(registration.update).not.toHaveBeenCalled();

    vi.advanceTimersByTime(6 * 60 * 1000);
    returnToTab();
    expect(registration.update).toHaveBeenCalledTimes(1);
  });
});
