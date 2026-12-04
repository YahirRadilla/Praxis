import { act } from "@testing-library/react";
import { Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, seedAuth, waitFor } from "../test-utils";
import PushNavigationListener from "./PushNavigationListener";
import { PUSH_NAVIGATE_MESSAGE } from "../services/pushMessages";

const api = vi.hoisted(() => ({ markNotificationReadRequest: vi.fn() }));
vi.mock("../services/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../services/api")>()),
  ...api,
}));

function CurrentLocation() {
  const location = useLocation();
  return <p data-testid="location">{location.pathname + location.search}</p>;
}

function renderListener(route = "/inicio") {
  return renderWithProviders(
    <>
      <PushNavigationListener />
      <Routes>
        <Route path="*" element={<CurrentLocation />} />
      </Routes>
    </>,
    { route },
  );
}

describe("PushNavigationListener", () => {
  let serviceWorker: EventTarget;

  beforeEach(() => {
    vi.clearAllMocks();
    api.markNotificationReadRequest.mockResolvedValue(undefined);
    seedAuth();
    serviceWorker = new EventTarget();
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: serviceWorker });
  });

  afterEach(() => {
    delete (navigator as unknown as Record<string, unknown>).serviceWorker;
  });

  it("opens the screen of a tapped notice and marks it read", async () => {
    renderListener();

    act(() => {
      serviceWorker.dispatchEvent(
        new MessageEvent("message", {
          data: { type: PUSH_NAVIGATE_MESSAGE, url: "/proyectos/4/actividades/9", notificationId: 12 },
        }),
      );
    });

    expect(await screen.findByText("/proyectos/4/actividades/9")).toBeInTheDocument();
    expect(api.markNotificationReadRequest).toHaveBeenCalledWith("test-token", 12);
  });

  it("ignores messages with an off-site url", async () => {
    renderListener();

    act(() => {
      serviceWorker.dispatchEvent(
        new MessageEvent("message", { data: { type: PUSH_NAVIGATE_MESSAGE, url: "//evil.example" } }),
      );
    });

    expect(screen.getByTestId("location")).toHaveTextContent("/inicio");
  });

  it("consumes the notification id when a notice opened a new window", async () => {
    renderListener("/proyectos/4?tab=equipo&pushNotification=7");

    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent(/^\/proyectos\/4\?tab=equipo$/),
    );
    expect(api.markNotificationReadRequest).toHaveBeenCalledWith("test-token", 7);
  });
});
