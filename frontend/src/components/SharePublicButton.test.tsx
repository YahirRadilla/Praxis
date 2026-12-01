import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SharePublicButton from "./SharePublicButton";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

describe("SharePublicButton", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
  });

  it("uses the native share menu with the canonical public URL", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "share", { configurable: true, value: share });
    window.history.pushState({}, "", "/proyectos/5?tab=equipo");

    await userEvent.click(render(<SharePublicButton title="Proyecto Agua" />).getByRole("button", { name: "Compartir Proyecto Agua" }));

    await waitFor(() =>
      expect(share).toHaveBeenCalledWith({
        title: "Proyecto Agua",
        text: "Mira Proyecto Agua en Praxis",
        url: "http://localhost:3000/proyectos/5",
      }),
    );
  });

  it("copies the canonical URL when the native API is unavailable", async () => {
    const clipboard = navigator.clipboard.writeText as ReturnType<typeof vi.fn>;
    window.history.pushState({}, "", "/retos/8?from=explore");

    render(<SharePublicButton title="Reto de agua" />);
    await userEvent.click(screen.getByRole("button", { name: "Compartir Reto de agua" }));

    await waitFor(() => expect(clipboard).toHaveBeenCalledWith("http://localhost:3000/retos/8"));
  });

  it("offers an explicit copy-link alternative even when native share exists", async () => {
    const clipboard = navigator.clipboard.writeText as ReturnType<typeof vi.fn>;
    Object.defineProperty(navigator, "share", { configurable: true, value: vi.fn() });

    render(<SharePublicButton title="Grupo de clase" />);
    await userEvent.click(screen.getByRole("button", { name: "Copiar enlace de Grupo de clase" }));

    expect(clipboard).toHaveBeenCalled();
  });
});
