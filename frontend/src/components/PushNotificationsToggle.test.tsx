import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, seedAuth, waitFor } from "../test-utils";
import PushNotificationsToggle from "./PushNotificationsToggle";

const push = vi.hoisted(() => ({
  getPushState: vi.fn(),
  enablePush: vi.fn(),
  disablePush: vi.fn(),
  syncPushSubscription: vi.fn(),
}));

vi.mock("../services/pushNotifications", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../services/pushNotifications")>()),
  ...push,
}));

describe("PushNotificationsToggle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    seedAuth();
  });

  it("does not ask for permission on render, only when the user turns it on", async () => {
    push.getPushState.mockResolvedValue("disabled");
    push.enablePush.mockResolvedValue("enabled");

    renderWithProviders(<PushNotificationsToggle />);
    const toggle = await screen.findByRole("switch", { name: "Avisos en este dispositivo" });

    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(push.enablePush).not.toHaveBeenCalled();

    await userEvent.click(toggle);

    expect(push.enablePush).toHaveBeenCalledWith("test-token");
    await waitFor(() => expect(toggle).toHaveAttribute("aria-checked", "true"));
  });

  it("turns push off for this device", async () => {
    push.getPushState.mockResolvedValue("enabled");
    push.disablePush.mockResolvedValue("disabled");

    renderWithProviders(<PushNotificationsToggle />);
    const toggle = await screen.findByRole("switch", { name: "Avisos en este dispositivo" });
    await userEvent.click(toggle);

    expect(push.disablePush).toHaveBeenCalledWith("test-token");
    await waitFor(() => expect(toggle).toHaveAttribute("aria-checked", "false"));
  });

  it.each([
    ["unsupported", /no admite avisos/],
    ["denied", /Bloqueaste los avisos/],
    ["needs-install", /pantalla de inicio/],
  ] as const)("falls back to the in-app inbox when push is %s", async (state, hint) => {
    push.getPushState.mockResolvedValue(state);

    renderWithProviders(<PushNotificationsToggle />);

    expect(await screen.findByText(hint)).toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
  });

  it("shows an error and keeps the switch usable if enabling fails", async () => {
    push.getPushState.mockResolvedValue("disabled");
    push.enablePush.mockRejectedValue(new Error("network"));

    renderWithProviders(<PushNotificationsToggle />);
    await userEvent.click(await screen.findByRole("switch"));

    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudieron activar los avisos");
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  });
});
