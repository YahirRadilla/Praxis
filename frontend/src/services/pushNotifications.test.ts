import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  disablePush,
  enablePush,
  getPushState,
  PushSetupError,
  urlBase64ToUint8Array,
} from "./pushNotifications";
import { isSafeAppPath } from "./pushMessages";

const api = vi.hoisted(() => ({
  getVapidPublicKeyRequest: vi.fn(),
  savePushSubscriptionRequest: vi.fn(),
  deletePushSubscriptionRequest: vi.fn(),
}));
vi.mock("./api", () => api);

// Any valid URL-safe base64 works; the browser is faked.
const PUBLIC_KEY = "BAECAwQ";

function fakeSubscription(key = urlBase64ToUint8Array(PUBLIC_KEY)) {
  return {
    endpoint: "https://push.example/sub-1",
    options: { applicationServerKey: key.buffer },
    toJSON: () => ({ endpoint: "https://push.example/sub-1", keys: { p256dh: "p", auth: "a" } }),
    unsubscribe: vi.fn().mockResolvedValue(true),
  };
}

interface FakeEnv {
  permission?: NotificationPermission;
  requestResult?: NotificationPermission;
  subscription?: ReturnType<typeof fakeSubscription> | null;
}

function installPushEnv({ permission = "default", requestResult = "granted", subscription = null }: FakeEnv = {}) {
  let current = subscription;
  const pushManager = {
    getSubscription: vi.fn(async () => current),
    subscribe: vi.fn(async () => {
      current = fakeSubscription();
      return current;
    }),
  };
  const registration = { pushManager };
  const NotificationStub = {
    permission,
    requestPermission: vi.fn(async () => {
      NotificationStub.permission = requestResult;
      return requestResult;
    }),
  };

  vi.stubGlobal("Notification", NotificationStub);
  vi.stubGlobal("PushManager", function PushManager() {});
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { getRegistration: vi.fn(async () => registration), ready: Promise.resolve(registration) },
  });
  return { pushManager, NotificationStub };
}

function uninstallPushEnv() {
  vi.unstubAllGlobals();
  // jsdom has no navigator.serviceWorker; remove our fake.
  delete (navigator as unknown as Record<string, unknown>).serviceWorker;
}

describe("pushNotifications", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.getVapidPublicKeyRequest.mockResolvedValue({ publicKey: PUBLIC_KEY });
    api.savePushSubscriptionRequest.mockResolvedValue({ ok: true });
    api.deletePushSubscriptionRequest.mockResolvedValue(undefined);
  });

  afterEach(uninstallPushEnv);

  it("reports unsupported browsers without touching the permission API", async () => {
    expect(await getPushState()).toBe("unsupported");
    expect(await enablePush("token")).toBe("unsupported");
    expect(api.savePushSubscriptionRequest).not.toHaveBeenCalled();
  });

  it("reads the state without ever prompting", async () => {
    const { NotificationStub } = installPushEnv({ permission: "default" });
    expect(await getPushState()).toBe("disabled");

    NotificationStub.permission = "denied";
    expect(await getPushState()).toBe("denied");

    NotificationStub.permission = "granted";
    expect(await getPushState()).toBe("disabled");

    expect(NotificationStub.requestPermission).not.toHaveBeenCalled();
  });

  it("asks for permission, subscribes and saves the subscription in the backend", async () => {
    const { pushManager, NotificationStub } = installPushEnv();

    expect(await enablePush("token")).toBe("enabled");

    expect(NotificationStub.requestPermission).toHaveBeenCalledTimes(1);
    expect(pushManager.subscribe).toHaveBeenCalledWith(
      expect.objectContaining({ userVisibleOnly: true }),
    );
    expect(api.savePushSubscriptionRequest).toHaveBeenCalledWith("token", {
      endpoint: "https://push.example/sub-1",
      keys: { p256dh: "p", auth: "a" },
    });
    expect(await getPushState()).toBe("enabled");
  });

  it("keeps the in-app inbox only when the user declines", async () => {
    const { pushManager } = installPushEnv({ requestResult: "denied" });

    expect(await enablePush("token")).toBe("denied");
    expect(pushManager.subscribe).not.toHaveBeenCalled();
    expect(api.savePushSubscriptionRequest).not.toHaveBeenCalled();
  });

  it("fails clearly when the server has no VAPID key configured", async () => {
    installPushEnv();
    api.getVapidPublicKeyRequest.mockResolvedValue({ publicKey: null });

    await expect(enablePush("token")).rejects.toBeInstanceOf(PushSetupError);
  });

  it("replaces a subscription made with a different VAPID key", async () => {
    const stale = fakeSubscription(new Uint8Array([9, 9, 9]));
    const { pushManager } = installPushEnv({ permission: "granted", subscription: stale });

    await enablePush("token");

    expect(stale.unsubscribe).toHaveBeenCalled();
    expect(pushManager.subscribe).toHaveBeenCalled();
  });

  it("disabling removes the subscription in the backend and the browser", async () => {
    const subscription = fakeSubscription();
    installPushEnv({ permission: "granted", subscription });

    await disablePush("token");

    expect(api.deletePushSubscriptionRequest).toHaveBeenCalledWith("token", "https://push.example/sub-1");
    expect(subscription.unsubscribe).toHaveBeenCalled();
  });
});

describe("isSafeAppPath", () => {
  it("accepts app paths and rejects anything that could leave the site", () => {
    expect(isSafeAppPath("/mensajes/3")).toBe(true);
    expect(isSafeAppPath("/proyectos/1?tab=equipo")).toBe(true);
    expect(isSafeAppPath("//evil.example/x")).toBe(false);
    expect(isSafeAppPath("/\\evil.example")).toBe(false);
    expect(isSafeAppPath("https://evil.example")).toBe(false);
    expect(isSafeAppPath("javascript:alert(1)")).toBe(false);
    expect(isSafeAppPath(undefined)).toBe(false);
  });
});
