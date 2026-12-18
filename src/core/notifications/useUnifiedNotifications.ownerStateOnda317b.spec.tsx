import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 317B: lista/badge/erro do useUnifiedNotifications não tinham dono.
// Na troca de conta na mesma aba, a conta nova herdava notificações e
// unreadCount da anterior até o fetch resolver — e para sempre se o fetch
// da conta nova falhasse (erro exibido sobre a caixa alheia).

const mocks = vi.hoisted(() => ({
  user: { id: "user-1" } as { id: string } | null,
  fetchNotifications: vi.fn(),
  getStats: vi.fn(),
  createRealtimeChannel: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("@/core/auth/hooks/useAuth", () => ({
  useAuth: () => ({ user: mocks.user }),
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), info: vi.fn() },
}));
vi.mock("sonner", () => ({
  toast: Object.assign(mocks.toast, { success: vi.fn() }),
}));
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

function notification(id: string, userId: string) {
  return {
    id,
    user_id: userId,
    type: "system",
    category: "system",
    title: `titulo-${id}`,
    message: "m",
    read: false,
    priority: "medium",
    metadata: {},
    created_at: "2026-12-18T02:00:00.000Z",
    deleted_at: null,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (cause: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("useUnifiedNotifications estado com dono (onda 317B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.user = { id: "user-1" };
    mocks.createRealtimeChannel.mockImplementation(() => () => undefined);
  });

  it("troca de conta não exibe lista/badge da conta anterior durante o fetch", async () => {
    const secondFetch = deferred<unknown[]>();
    mocks.fetchNotifications
      .mockResolvedValueOnce([notification("id-a", "user-1")])
      .mockReturnValueOnce(secondFetch.promise);
    mocks.getStats
      .mockResolvedValueOnce({ total: 1, unread: 1 })
      .mockResolvedValue({ total: 0, unread: 0 });

    const view = renderHook(() => useUnifiedNotifications());
    await waitFor(() =>
      expect(view.result.current.notifications.map((n) => n.id)).toEqual([
        "id-a",
      ]),
    );
    expect(view.result.current.unreadCount).toBe(1);

    mocks.user = { id: "user-2" };
    view.rerender();

    // Primeiro render da conta nova: nada da anterior, ainda carregando.
    expect(view.result.current.notifications).toEqual([]);
    expect(view.result.current.unreadCount).toBe(0);
    expect(view.result.current.error).toBeNull();
    expect(view.result.current.loading).toBe(true);

    await act(async () => {
      secondFetch.resolve([notification("id-b", "user-2")]);
    });
    await waitFor(() =>
      expect(view.result.current.notifications.map((n) => n.id)).toEqual([
        "id-b",
      ]),
    );
    expect(view.result.current.loading).toBe(false);
  });

  it("fetch da conta nova falhando não mantém a caixa da anterior sob o erro", async () => {
    mocks.fetchNotifications
      .mockResolvedValueOnce([notification("id-a", "user-1")])
      .mockRejectedValueOnce(new Error("db down"));
    // Contadores são leitura independente (349B): os da conta nova
    // resolvem zerados; o badge da anterior não pode vazar.
    mocks.getStats
      .mockResolvedValueOnce({ total: 1, unread: 1 })
      .mockResolvedValue({ total: 0, unread: 0 });

    const view = renderHook(() => useUnifiedNotifications());
    await waitFor(() =>
      expect(view.result.current.notifications).toHaveLength(1),
    );

    mocks.user = { id: "user-2" };
    view.rerender();

    await waitFor(() => expect(view.result.current.error).not.toBeNull());
    expect(view.result.current.notifications).toEqual([]);
    expect(view.result.current.unreadCount).toBe(0);
    expect(view.result.current.loading).toBe(false);
  });

  it("logout não mantém lista/badge da conta que saiu", async () => {
    mocks.fetchNotifications.mockResolvedValue([
      notification("id-a", "user-1"),
    ]);
    mocks.getStats.mockResolvedValue({ total: 1, unread: 1 });

    const view = renderHook(() => useUnifiedNotifications());
    await waitFor(() =>
      expect(view.result.current.unreadCount).toBe(1),
    );

    mocks.user = null;
    view.rerender();

    expect(view.result.current.notifications).toEqual([]);
    expect(view.result.current.unreadCount).toBe(0);
  });
});
