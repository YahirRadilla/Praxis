import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import App from "./App";
import { AuthProvider } from "./context/AuthContext";
import { ThemeProvider } from "./context/ThemeContext";
import "./styles/global.css";
import { installChunkReloadHandler } from "./utils/chunkReload";
import { prunePublicApiCache } from "./services/publicApiCache";

// After a deploy, a tab opened earlier may ask for page chunks that no longer
// exist: reload once to pick up the new version instead of failing.
installChunkReloadHandler();

// Trim the offline copy of public API responses once the page is idle, so it
// never competes with the first render.
window.addEventListener("load", () => {
  const prune = () => void prunePublicApiCache();
  if ("requestIdleCallback" in window) window.requestIdleCallback(prune, { timeout: 10_000 });
  else setTimeout(prune, 5_000);
});

const queryClient = new QueryClient();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <App />
          <Toaster
            position="top-center"
            richColors={false}
            toastOptions={{
              classNames: {
                toast: "!bg-paper-raised !border !border-rule !rounded-xl !shadow-sm",
                icon: "!text-ink",
                title: "!text-ink !text-[13.5px] !font-semibold !font-body",
                description: "!text-ink-soft !text-[12.5px] !font-body",
                actionButton: "!bg-ink !text-paper !rounded-full",
                cancelButton: "!bg-transparent !text-ink-soft",
                closeButton: "!bg-paper-raised !border-rule !text-ink-soft",
                error: "!border-danger",
                success: "!border-surface-accent",
              },
            }}
          />
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  </StrictMode>,
);
