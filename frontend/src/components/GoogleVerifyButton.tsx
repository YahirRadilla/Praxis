import { useEffect, useRef } from "react";
import { useVerifyAccountWithGoogle } from "../hooks/useProfile";

// Google Identity Services ships no official npm types package for just this
// one integration point (`initialize`/`renderButton`), so this declares the
// minimal shape of the `window.google` global the GSI script adds.
declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential: string }) => void;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: { theme?: string; size?: string; text?: string; locale?: string },
          ) => void;
        };
      };
    };
  }
}

const GSI_SRC = "https://accounts.google.com/gsi/client";
let gsiPromise: Promise<void> | null = null;

/**
 * Loads Google Identity Services only when this button is shown (it used to
 * be a global <script> in index.html, costing every page ~90 KB of JS).
 * Resolves once `window.google` exists; shared across mounts.
 */
function loadGoogleIdentityServices(): Promise<void> {
  if (window.google) return Promise.resolve();
  gsiPromise ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = GSI_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gsiPromise = null;
      reject(new Error("No se pudo cargar Google Identity Services."));
    };
    document.head.appendChild(script);
  });
  return gsiPromise;
}

function GoogleVerifyButton() {
  const buttonRef = useRef<HTMLDivElement>(null);
  const verifyAccount = useVerifyAccountWithGoogle();

  useEffect(() => {
    if (window.google) {
      renderGoogleButton();
      return;
    }
    let cancelled = false;
    loadGoogleIdentityServices()
      .then(() => {
        if (!cancelled) renderGoogleButton();
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // Google reads `client_id` and the callback once; the mutation object is
    // stable enough across renders not to need re-initializing on each one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function renderGoogleButton() {
    if (!window.google || !buttonRef.current) return;

    window.google.accounts.id.initialize({
      client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID,
      callback: (response) => {
        verifyAccount.mutate(response.credential);
      },
    });

    window.google.accounts.id.renderButton(buttonRef.current, {
      theme: "outline",
      size: "large",
      text: "Verificar con Google",
      locale: "es",
    });
  }

  return <div ref={buttonRef} />;
}

export default GoogleVerifyButton;
