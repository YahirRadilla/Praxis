import { Component, type ErrorInfo, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { isReloadingForNewVersion } from "../utils/chunkReload";
import { PRIMARY_BUTTON } from "../utils/statusStyles";

interface ErrorBoundaryProps {
  children: ReactNode;
  /** When this changes (e.g. the route), the boundary clears its error. */
  resetKey?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Last line of defense for render errors, including a page chunk that fails
 * to load. Without it React unmounts the whole tree and the screen goes blank.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Error al mostrar la página.", error, info.componentStack);
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    if (isReloadingForNewVersion()) {
      return (
        <div className="min-h-dvh flex items-center justify-center bg-surface-ground px-6" aria-busy="true">
          <p className="text-ink-soft m-0" role="status">
            Cargando la versión más reciente de Praxis…
          </p>
        </div>
      );
    }

    return (
      <div className="min-h-dvh flex flex-col items-center justify-center gap-4 text-center bg-surface-ground px-6">
        <h1 className="font-heading text-[22px] font-bold text-ink m-0">No se pudo cargar esta página</h1>
        <p className="text-ink-soft m-0 max-w-md">
          {navigator.onLine
            ? "Puede que haya una versión nueva de Praxis. Recarga para continuar."
            : "Parece que no tienes conexión. Conéctate a internet y vuelve a intentarlo."}
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className={`rounded-full text-[13px] font-bold py-2.5 px-5 cursor-pointer ${PRIMARY_BUTTON}`}
        >
          Recargar
        </button>
      </div>
    );
  }
}

/** Error boundary that resets when the route changes. Must be inside the router. */
function AppErrorBoundary({ children }: { children: ReactNode }) {
  const location = useLocation();
  return <ErrorBoundary resetKey={location.pathname}>{children}</ErrorBoundary>;
}

export default AppErrorBoundary;
