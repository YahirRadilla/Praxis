import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import type { AuthResponse, AuthUser } from "../types/auth";
import { disablePush } from "../services/pushNotifications";
import { clearPostableProjects } from "../services/offlineProgressDrafts";

const STORAGE_KEY = "praxis_auth";

interface StoredAuth {
  user: AuthUser;
  token: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  isAuthenticated: boolean;
  setAuth: (auth: AuthResponse) => void;
  clearAuth: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readStoredAuth(): StoredAuth | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as StoredAuth) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [stored, setStored] = useState<StoredAuth | null>(() => readStoredAuth());

  const value = useMemo<AuthContextValue>(
    () => ({
      user: stored?.user ?? null,
      token: stored?.token ?? null,
      isAuthenticated: stored !== null,
      setAuth: (auth) => {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(auth));
        setStored(auth);
      },
      clearAuth: () => {
        // Stop this device's system notices before forgetting the token, so
        // the next person using this browser doesn't get the previous
        // user's notices. Fire-and-forget: logout must not wait on it.
        void disablePush(stored?.token ?? null).catch(() => undefined);
        // Forget this account's project names saved for offline drafts. The
        // drafts themselves stay, tied to the account, for its next login.
        if (stored) void clearPostableProjects(stored.user.id).catch(() => undefined);
        localStorage.removeItem(STORAGE_KEY);
        setStored(null);
      },
    }),
    [stored],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth debe usarse dentro de <AuthProvider>");
  }
  return ctx;
}
