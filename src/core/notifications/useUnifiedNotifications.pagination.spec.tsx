import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  user: { id: "user-1" } as { id: string } | null,
  fetchNotifications: vi.fn(),
  getStats: vi.fn(),
  createRealtimeChannel: vi.fn(),
}));

vi.mock("@/core/auth/hooks/useAuth", () => ({
  useAuth: () => ({ user: mocks.user }),
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), info: vi.fn() },
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn() }) }));
vi.mock("./services/NotificationService", () => ({
  notificationService: {
    fetchNotifications: mocks.fetchNotifications,
    getStats: mocks.getStats,
    createRealtimeChannel: mocks.createRealtimeChannel,
    markAsRead: vi.fn(),
    markAllAsRead: vi.fn(),
    deleteNotification: vi.fn(),
  },
}));

import { useUnifiedNotifications } from "./useUnifiedNotifications";

function notification(id: string, createdAt: string) {
  return {
    id,
    user_id: "user-1",
    type: "system",
    category: "system",
    title: `n-${id}`,
    message: "m",
    read: false,
    priority: "medium",
    metadata: {},
    created_at: createdAt,
    deleted_at: null,
  };
}

const page1 = [
  notification("id-3", "2026-12-18T03:00:00.000Z"),
  notification("id-2", "2026-12-18T02:00:00.000Z"),
];
const page2 = [notification("id-1", "2026-12-18T01:00:00.000Z")];

describe("useUnifiedNotifications paginação por cursor (onda 283B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.user = { id: "user-1" };
    mocks.getStats.mockResolvedValue({ total: 3, unread: 3 });
    mocks.createRealtimeChannel.mockReturnValue(() => undefined);
  });

  it("página cheia expõe hasMore e loadMore busca anteriores pelo cursor (created_at,id) do último item", async () => {
    mocks.fetchNotifications
      .mockResolvedValueOnce(page1)
      .mockResolvedValueOnce(page2);

    const { result } = renderHook(() =>
      useUnifiedNotifications({ filters: { limit: 2 }, enableToast: false }),
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.notifications.map((n) => n.id)).toEqual(["id-3", "id-2"]);
    expect(result.current.hasMore).toBe(true);

    await act(async () => {
      await expect(result.current.loadMore()).resolves.toBe(true);
    });

    expect(mocks.fetchNotifications).toHaveBeenLastCalledWith({
      limit: 2,
      cursor: { createdAt: "2026-12-18T02:00:00.000Z", id: "id-2" },
    });
    expect(result.current.notifications.map((n) => n.id)).toEqual([
      "id-3",
      "id-2",
      "id-1",
    ]);
    // Página curta prova o fim: sem botão fantasma.
    expect(result.current.hasMore).toBe(false);
    expect(result.current.loadMoreError).toBeNull();
  });

  it("erro no loadMore preserva lista, hasMore e cursor — retry repete a mesma página", async () => {
    mocks.fetchNotifications
      .mockResolvedValueOnce(page1)
      .mockRejectedValueOnce(new Error("rede caiu"))
      .mockResolvedValueOnce(page2);

    const { result } = renderHook(() =>
      useUnifiedNotifications({ filters: { limit: 2 }, enableToast: false }),
    );
    await waitFor(() => expect(result.current.hasMore).toBe(true));

    await act(async () => {
      await expect(result.current.loadMore()).resolves.toBe(false);
    });
    expect(result.current.notifications.map((n) => n.id)).toEqual(["id-3", "id-2"]);
    expect(result.current.hasMore).toBe(true);
    expect(result.current.loadMoreError).not.toBeNull();
    expect(result.current.error).toBeNull();

    await act(async () => {
      await expect(result.current.loadMore()).resolves.toBe(true);
    });
    expect(mocks.fetchNotifications).toHaveBeenLastCalledWith({
      limit: 2,
      cursor: { createdAt: "2026-12-18T02:00:00.000Z", id: "id-2" },
    });
    expect(result.current.notifications.map((n) => n.id)).toEqual([
      "id-3",
      "id-2",
      "id-1",
    ]);
    expect(result.current.loadMoreError).toBeNull();
  });

  it("primeira página curta não promete anteriores e loadMore é no-op sem chamar o serviço", async () => {
    mocks.fetchNotifications.mockResolvedValueOnce(page2);

    const { result } = renderHook(() =>
      useUnifiedNotifications({ filters: { limit: 2 }, enableToast: false }),
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.hasMore).toBe(false);

    await act(async () => {
      await expect(result.current.loadMore()).resolves.toBe(false);
    });
    expect(mocks.fetchNotifications).toHaveBeenCalledTimes(1);
  });

  it("dedupe por id quando a página seguinte repete item já exibido", async () => {
    mocks.fetchNotifications
      .mockResolvedValueOnce(page1)
      .mockResolvedValueOnce([page1[1], page2[0]]);

    const { result } = renderHook(() =>
      useUnifiedNotifications({ filters: { limit: 2 }, enableToast: false }),
    );
    await waitFor(() => expect(result.current.hasMore).toBe(true));

    await act(async () => {
      await result.current.loadMore();
    });
    expect(result.current.notifications.map((n) => n.id)).toEqual([
      "id-3",
      "id-2",
      "id-1",
    ]);
  });
});
