import { describe, expect, it, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders, seedAuth } from "../test-utils";
import Inicio from "./Inicio";
import * as api from "../services/api";
import { ApiError } from "../services/api";
import type { FeedUpdate } from "../types/activity";

vi.mock("../services/api", async () => {
  const actual = await vi.importActual<typeof import("../services/api")>("../services/api");
  return {
    ...actual,
    listFeedRequest: vi.fn(),
    listMyProjectsRequest: vi.fn(),
    listSdgsRequest: vi.fn(),
    listCategoriesRequest: vi.fn(),
    getUnreadCountRequest: vi.fn(),
    listNotificationsRequest: vi.fn(),
  };
});

function updateFixture(overrides: Partial<FeedUpdate> = {}): FeedUpdate {
  return {
    id: 10,
    projectId: 1,
    activityId: null,
    authorId: 7,
    text: "Avance de la semana",
    postedToFeed: true,
    validated: false,
    createdAt: new Date().toISOString(),
    author: { id: 7, name: "Autora del Avance" },
    evidence: [],
    project: { id: 1, name: "Proyecto Agua Limpia", sdgs: [], categories: [] },
    likeCount: 3,
    likedByMe: false,
    ...overrides,
  };
}

beforeEach(() => {
  vi.mocked(api.listFeedRequest).mockReset();
  vi.mocked(api.listMyProjectsRequest).mockResolvedValue([]);
  vi.mocked(api.listSdgsRequest).mockResolvedValue([]);
  vi.mocked(api.listCategoriesRequest).mockResolvedValue([]);
  vi.mocked(api.getUnreadCountRequest).mockResolvedValue({ count: 0 });
  vi.mocked(api.listNotificationsRequest).mockResolvedValue([]);
  seedAuth();
});

describe("Inicio — feed", () => {
  it("shows the posts with their like button for a live feed", async () => {
    vi.mocked(api.listFeedRequest).mockResolvedValue({ updates: [updateFixture()], offlineCopy: false });
    renderWithProviders(<Inicio />);

    expect(await screen.findByText("Avance de la semana")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Me gusta" })).toBeInTheDocument();
    expect(screen.queryByText(/última copia pública guardada/i)).not.toBeInTheDocument();
  });

  it("shows the saved public feed with a notice and no like buttons when offline", async () => {
    vi.mocked(api.listFeedRequest).mockResolvedValue({ updates: [updateFixture()], offlineCopy: true });
    renderWithProviders(<Inicio />);

    expect(await screen.findByText("Avance de la semana")).toBeInTheDocument();
    expect(screen.getByText(/última copia pública guardada/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Me gusta" })).not.toBeInTheDocument();
  });

  it("explains the failure, with a retry button, when there is no saved feed", async () => {
    vi.mocked(api.listFeedRequest).mockRejectedValue(new TypeError("Failed to fetch"));
    renderWithProviders(<Inicio />);

    expect(await screen.findByText(/No se pudo cargar el feed/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });

  it("keeps the server's own error (not a connection failure) as the retry state", async () => {
    vi.mocked(api.listFeedRequest).mockRejectedValue(new ApiError("Error interno", 500));
    renderWithProviders(<Inicio />);

    expect(await screen.findByText(/No se pudo cargar el feed/i)).toBeInTheDocument();
  });
});
