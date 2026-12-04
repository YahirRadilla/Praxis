import webpush from "web-push";

/**
 * Lazily configures `web-push` with the VAPID keys from the environment.
 *
 * Push is optional: when any of VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY /
 * VAPID_SUBJECT is missing (local dev, tests), `getWebPush()` returns null and
 * callers skip delivery — the in-app notification inbox keeps working as is.
 * Generate a key pair with `npx web-push generate-vapid-keys`.
 */
let configured: boolean | null = null;

export function getVapidPublicKey(): string | null {
  return process.env.VAPID_PUBLIC_KEY?.trim() || null;
}

export function getWebPush(): typeof webpush | null {
  if (configured === null) {
    const publicKey = getVapidPublicKey();
    const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
    const subject = process.env.VAPID_SUBJECT?.trim();

    if (!publicKey || !privateKey || !subject) {
      configured = false;
    } else {
      try {
        webpush.setVapidDetails(subject, publicKey, privateKey);
        configured = true;
      } catch (error) {
        console.error("Claves VAPID inválidas; los avisos push quedan desactivados.", error);
        configured = false;
      }
    }
  }
  return configured ? webpush : null;
}

/** Test-only: forget the cached configuration so env changes take effect. */
export function resetWebPushConfigForTests() {
  configured = null;
}
