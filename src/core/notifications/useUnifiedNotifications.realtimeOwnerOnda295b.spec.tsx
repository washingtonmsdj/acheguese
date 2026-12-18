import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 295B: o callback realtime não conferia o dono do evento. Troca de
// conta na mesma aba com evento da conta anterior em voo (ou evento de
// outro user_id) inseria a notificação alheia na lista/badge da conta
// ativa e disparava toast com título/mensagem dela.

const mocks = vi.hoisted(() => ({
  user: { id: "user-1" } as { id: string } | null,
  fetchNotifications: vi.fn(),
  getStats: vi.fn(),
  createRealtimeChannel: vi.fn(),
  toast: vi.fn(),
  callbacks: [] as Array<
    (change: { eventType: string; notification: unknown }) => void
  >,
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
    title: `segredo-${id}`,
    message: "m",
    read: false,
    priority: "medium",
    metadata: {},
    created_at: "2026-12-18T02:00:00.000Z",
    deleted_at: null,
  };
}

describe("useUnifiedNotifications realtime só do dono ativo (onda 295B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.user = { id: "user-1" };
    mocks.callbacks = [];
    mocks.fetchNotifications.mockResolvedValue([]);
    mocks.getStats.mockResolvedValue({ total: 0, unread: 0 });
    mocks.createRealtimeChannel.mockImplementation(
      (
        _userId: string,
        callback: (change: {
          eventType: string;
          notification: unknown;
        }) => void,
      ) => {
        mocks.callbacks.push(callback);
        return () => undefined;
      },
    );
  });

  it("evento da conta anterior após troca não entra na lista, badge nem toast", async () => {
    const view = renderHook(() => useUnifiedNotifications());
    await waitFor(() => expect(view.result.current.loading).toBe(false));
    const staleCallback = mocks.callbacks[0];

    mocks.user = { id: "user-2" };
    view.rerender();
    await waitFor(() => expect(view.result.current.loading).toBe(false));

    act(() => {
      staleCallback({
        eventType: "INSERT",
        notification: notification("id-a", "user-1"),
      });
    });

    expect(view.result.current.notifications).toEqual([]);
    expect(view.result.current.unreadCount).toBe(0);
    expect(mocks.toast).not.toHaveBeenCalled();
  });

  it("evento com user_id alheio é ignorado em INSERT e UPDATE", async () => {
    const view = renderHook(() => useUnifiedNotifications());
    await waitFor(() => expect(view.result.current.loading).toBe(false));
    const callback = mocks.callbacks[0];

    act(() => {
      callback({
        eventType: "INSERT",
        notification: notification("id-x", "user-9"),
      });
      callback({
        eventType: "UPDATE",
        notification: notification("id-y", "user-9"),
      });
    });

    expect(view.result.current.notifications).toEqual([]);
    expect(view.result.current.unreadCount).toBe(0);
    expect(mocks.toast).not.toHaveBeenCalled();
  });

  it("evento legítimo da conta ativa continua entrando", async () => {
    const view = renderHook(() => useUnifiedNotifications());
    await waitFor(() => expect(view.result.current.loading).toBe(false));

    act(() => {
      mocks.callbacks[0]({
        eventType: "INSERT",
        notification: notification("id-ok", "user-1"),
      });
    });

    expect(view.result.current.notifications.map((n) => n.id)).toEqual([
      "id-ok",
    ]);
    expect(view.result.current.unreadCount).toBe(1);
    expect(mocks.toast).toHaveBeenCalledTimes(1);
  });
});
