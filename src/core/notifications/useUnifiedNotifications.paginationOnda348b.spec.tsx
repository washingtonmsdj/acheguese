import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 348B: a caixa de notificações pedia limit 50 e parava aí —
// notificações anteriores existiam no servidor (o serviço já aceita
// cursor) mas eram inacessíveis na UI, sem declarar o truncamento.
// O hook precisa paginar por cursor amarrado a dono+filtro, erro de
// página mantém lista+retry e realtime não expulsa página carregada.

const USER_ID = "11111111-1111-4111-8111-111111111111";

type Change = { eventType: "INSERT" | "UPDATE"; notification: unknown };
type Filters = {
  limit?: number;
  cursor?: { createdAt: string; id: string };
};

const service = vi.hoisted(() => ({
  fetchNotifications: vi.fn(),
  getStats: vi.fn(),
  createRealtimeChannel: vi.fn(),
  markAsRead: vi.fn(),
  markAllAsRead: vi.fn(),
  deleteNotification: vi.fn(),
  realtimeCallback: null as ((change: Change) => void) | null,
}));

vi.mock("@/core/auth/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: USER_ID } }),
}));

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn() }) }));

vi.mock("./services/NotificationService", () => ({
  notificationService: {
    fetchNotifications: service.fetchNotifications,
    getStats: service.getStats,
    createRealtimeChannel: service.createRealtimeChannel,
    markAsRead: service.markAsRead,
    markAllAsRead: service.markAllAsRead,
    deleteNotification: service.deleteNotification,
  },
}));

import { useUnifiedNotifications } from "./useUnifiedNotifications";

function notification(id: string, day: number) {
  return {
    id,
    user_id: USER_ID,
    type: "system",
    category: "system",
    title: `N-${id}`,
    message: "msg",
    read: false,
    priority: "medium",
    metadata: {},
    created_at: `2026-12-${String(day).padStart(2, "0")}T10:00:00.000Z`,
    deleted_at: null,
  };
}

// Desc por created_at, como o serviço entrega.
const ALL = [
  notification("n5", 18),
  notification("n4", 17),
  notification("n3", 16),
  notification("n2", 15),
  notification("n1", 14),
];

function pageFrom(filters: Filters) {
  const start = filters.cursor
    ? ALL.findIndex((item) => item.id === filters.cursor?.id) + 1
    : 0;
  return ALL.slice(start, start + (filters.limit ?? 30));
}

async function renderLoaded() {
  const rendered = renderHook(() =>
    useUnifiedNotifications({ filters: { limit: 2 }, enableToast: false }),
  );
  await waitFor(() => expect(rendered.result.current.loading).toBe(false));
  return rendered;
}

describe("useUnifiedNotifications paginação (onda 348B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    service.realtimeCallback = null;
    service.fetchNotifications.mockImplementation(async (filters: Filters) =>
      pageFrom(filters),
    );
    service.getStats.mockResolvedValue({ total: 5, unread: 5 });
    service.createRealtimeChannel.mockImplementation(
      (_userId: string, callback: (change: Change) => void) => {
        service.realtimeCallback = callback;
        return () => undefined;
      },
    );
  });

  it("pagina anteriores via cursor até esgotar, sem duplicar", async () => {
    const { result } = await renderLoaded();
    expect(result.current.notifications.map((n) => n.id)).toEqual(["n5", "n4"]);
    expect(result.current.hasMore).toBe(true);

    await act(async () => {
      await result.current.loadMore();
    });
    expect(result.current.notifications.map((n) => n.id)).toEqual([
      "n5",
      "n4",
      "n3",
      "n2",
    ]);
    expect(service.fetchNotifications).toHaveBeenLastCalledWith(
      expect.objectContaining({
        cursor: { createdAt: ALL[1].created_at, id: "n4" },
      }),
    );
    expect(result.current.hasMore).toBe(true);

    await act(async () => {
      await result.current.loadMore();
    });
    expect(result.current.notifications.map((n) => n.id)).toEqual([
      "n5",
      "n4",
      "n3",
      "n2",
      "n1",
    ]);
    expect(result.current.hasMore).toBe(false);
  });

  it("erro ao paginar mantém lista e hasMore, e o retry funciona", async () => {
    const { result } = await renderLoaded();
    service.fetchNotifications.mockRejectedValueOnce(new Error("rede"));

    await act(async () => {
      await result.current.loadMore();
    });
    expect(result.current.notifications.map((n) => n.id)).toEqual(["n5", "n4"]);
    expect(result.current.hasMore).toBe(true);
    expect(result.current.loadMoreError).not.toBeNull();
    expect(result.current.error).toBeNull();

    await act(async () => {
      await result.current.loadMore();
    });
    expect(result.current.notifications.map((n) => n.id)).toEqual([
      "n5",
      "n4",
      "n3",
      "n2",
    ]);
    expect(result.current.loadMoreError).toBeNull();
  });

  it("realtime não expulsa página anterior já carregada", async () => {
    const { result } = await renderLoaded();
    await act(async () => {
      await result.current.loadMore();
    });
    expect(result.current.notifications).toHaveLength(4);

    act(() => {
      service.realtimeCallback?.({
        eventType: "INSERT",
        notification: notification("n6", 19),
      });
    });

    expect(result.current.notifications.map((n) => n.id)).toEqual([
      "n6",
      "n5",
      "n4",
      "n3",
      "n2",
    ]);
  });
});
