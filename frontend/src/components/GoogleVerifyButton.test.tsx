import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderWithProviders, seedAuth } from "../test-utils";
import GoogleVerifyButton from "./GoogleVerifyButton";

const GSI_SRC = "https://accounts.google.com/gsi/client";

describe("GoogleVerifyButton", () => {
  afterEach(() => {
    delete (window as { google?: unknown }).google;
    document.head.querySelectorAll(`script[src="${GSI_SRC}"]`).forEach((s) => s.remove());
  });

  it("loads Google Identity Services only when the button is shown, then renders it", async () => {
    seedAuth();
    const renderButton = vi.fn();
    const initialize = vi.fn();

    renderWithProviders(<GoogleVerifyButton />);

    const script = document.head.querySelector<HTMLScriptElement>(`script[src="${GSI_SRC}"]`);
    expect(script).not.toBeNull();
    expect(renderButton).not.toHaveBeenCalled();

    (window as unknown as { google: unknown }).google = {
      accounts: { id: { initialize, renderButton } },
    };
    await act(async () => {
      script!.onload?.(new Event("load"));
    });

    expect(initialize).toHaveBeenCalledTimes(1);
    expect(renderButton).toHaveBeenCalledTimes(1);
  });
});
