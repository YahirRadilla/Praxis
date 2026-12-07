import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ErrorBoundary } from "./AppErrorBoundary";
import { handleChunkLoadError, resetChunkReloadState } from "../utils/chunkReload";

function Broken(): never {
  throw new TypeError("Failed to fetch dynamically imported module");
}

describe("ErrorBoundary", () => {
  beforeEach(() => {
    sessionStorage.clear();
    resetChunkReloadState();
    // React logs caught render errors; keep the test output clean.
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows a reload screen instead of a blank page when a page fails", () => {
    render(
      <ErrorBoundary>
        <Broken />
      </ErrorBoundary>,
    );

    expect(screen.getByRole("heading", { name: "No se pudo cargar esta página" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Recargar" })).toBeInTheDocument();
  });

  it("explains that the app is reloading when a new version is being fetched", () => {
    handleChunkLoadError(vi.fn());

    render(
      <ErrorBoundary>
        <Broken />
      </ErrorBoundary>,
    );

    expect(screen.getByRole("status")).toHaveTextContent("Cargando la versión más reciente de Praxis");
    expect(screen.queryByRole("button", { name: "Recargar" })).not.toBeInTheDocument();
  });

  it("clears the error when the route changes", () => {
    const { rerender } = render(
      <ErrorBoundary resetKey="/retos/1">
        <Broken />
      </ErrorBoundary>,
    );
    expect(screen.getByRole("button", { name: "Recargar" })).toBeInTheDocument();

    rerender(
      <ErrorBoundary resetKey="/explorar">
        <p>Explorar</p>
      </ErrorBoundary>,
    );
    expect(screen.getByText("Explorar")).toBeInTheDocument();
  });
});
