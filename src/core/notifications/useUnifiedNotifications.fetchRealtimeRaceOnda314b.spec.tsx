import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 314B: o snapshot de um fetch iniciado antes de um evento realtime
// sobrescrevia lista/badge ao resolver — notificação recém-chegada sumia,
// lida em outro aparelho voltava a não-lida e apagada ressuscitava, sem
// nova entrega realtime para corrigir.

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

function notification(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    user_id: "user-1",
    type: "system",
    category: "system",
    title: `titulo-${id}`,
    message: "m",
    read: false,
    priority: "medium",
    metadata: {},
    created_at: "2026-12-18T02:00:00.000Z",
    deleted_at: null,
    ...overrides,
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

describe("useUnifiedNotifications fetch × realtime (onda 314B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.user = { id: "user-1" };
    mocks.callbacks = [];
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

  it("INSERT durante o fetch não some quando o snapshot antigo resolve", async () => {
    const firstFetch = deferred<unknown[]>();
    mocks.fetchNotifications
      .mockReturnValueOnce(firstFetch.promise)
      .mockResolvedValue([notification("id-new"), notification("id-old")]);
    mocks.getStats
      .mockResolvedValueOnce({ total: 1, unread: 1 })
      .mockResolvedValue({ total: 2, unread: 2 });

    const view = renderHook(() => useUnifiedNotifications());
    await waitFor(() => expect(mocks.callbacks).toHaveLength(1));

    act(() => {
      mocks.callbacks[0]({
        eventType: "INSERT",
        notification: notification("id-new"),
      });
    });
    expect(view.result.current.notifications.map((n) => n.id)).toEqual([
      "id-new",
    ]);

    // Snapshot tirado antes do INSERT: só conhece id-old.
    await act(async () => {
      firstFetch.resolve([notification("id-old")]);
    });

    await waitFor(() =>
      expect(view.result.current.notifications.map((n) => n.id)).toEqual([
        "id-new",
        "id-old",
      ]),
    );
    expect(view.result.current.unreadCount).toBe(2);
    expect(mocks.fetchNotifications).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(view.result.current.loading).toBe(false));
  });

  it("UPDATE (lida em outro aparelho) durante o fetch não é revertido pelo snapshot", async () => {
    const firstFetch = deferred<unknown[]>();
    mocks.fetchNotifications
      .mockReturnValueOnce(firstFetch.promise)
      .mockResolvedValue([notification("id-a", { read: true })]);
    mocks.getStats
      .mockResolvedValueOnce({ total: 1, unread: 1 })
      .mockResolvedValue({ total: 1, unread: 0 });

    const view = renderHook(() => useUnifiedNotifications());
    await waitFor(() => expect(mocks.callbacks).toHaveLength(1));

    act(() => {
      mocks.callbacks[0]({
        eventType: "UPDATE",
        notification: notification("id-a", { read: true }),
      });
    });

    await act(async () => {
      firstFetch.resolve([notification("id-a", { read: false })]);
    });

    await waitFor(() =>
      expect(view.result.current.notifications[0]?.read).toBe(true),
    );
    expect(view.result.current.unreadCount).toBe(0);
    expect(mocks.fetchNotifications).toHaveBeenCalledTimes(2);
  });

  it("fetch sem evento realtime no meio não refaz a busca", async () => {
    mocks.fetchNotifications.mockResolvedValue([notification("id-a")]);
    mocks.getStats.mockResolvedValue({ total: 1, unread: 1 });

    const view = renderHook(() => useUnifiedNotifications());
    await waitFor(() => expect(view.result.current.loading).toBe(false));

    expect(view.result.current.notifications.map((n) => n.id)).toEqual([
      "id-a",
    ]);
    expect(mocks.fetchNotifications).toHaveBeenCalledTimes(1);
  });
});
