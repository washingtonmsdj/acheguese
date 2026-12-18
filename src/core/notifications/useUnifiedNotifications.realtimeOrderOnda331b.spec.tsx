import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 331B: evento realtime (INSERT atrasado ou UPDATE de notificação fora
// da página) era inserido no topo da lista, fora da ordem canônica do
// serviço (created_at desc, id desc) — notificação antiga aparecia como a
// mais nova e, no limite da página, expulsava uma mais recente.

const USER_ID = "11111111-1111-4111-8111-111111111111";

type Change = { eventType: "INSERT" | "UPDATE"; notification: unknown };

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

function notification(id: string, createdAt: string, read = false) {
  return {
    id,
    user_id: USER_ID,
    type: "system",
    category: "system",
    title: `N-${id}`,
    message: "msg",
    read,
    priority: "medium",
    metadata: {},
    created_at: createdAt,
    deleted_at: null,
  };
}

const NEWER = notification("n-newer", "2026-12-18T10:00:00.000Z");
const OLDER = notification("n-older", "2026-12-17T10:00:00.000Z", true);
const OLDEST = notification("n-oldest", "2026-12-16T10:00:00.000Z", true);

async function renderLoaded(limit = 50) {
  const rendered = renderHook(() =>
    useUnifiedNotifications({ filters: { limit }, enableToast: false }),
  );
  await waitFor(() => expect(rendered.result.current.loading).toBe(false));
  expect(service.realtimeCallback).not.toBeNull();
  return rendered;
}

function emit(change: Change) {
  act(() => {
    service.realtimeCallback?.(change);
  });
}

describe("useUnifiedNotifications realtime order (onda 331B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    service.realtimeCallback = null;
    service.fetchNotifications.mockResolvedValue([NEWER]);
    service.getStats.mockResolvedValue({ total: 1, unread: 1 });
    service.createRealtimeChannel.mockImplementation(
      (_userId: string, callback: (change: Change) => void) => {
        service.realtimeCallback = callback;
        return () => undefined;
      },
    );
  });

  it("UPDATE de notificação fora da página entra na posição cronológica, não no topo", async () => {
    const { result } = await renderLoaded();

    emit({ eventType: "UPDATE", notification: OLDER });

    expect(result.current.notifications.map((n) => n.id)).toEqual([
      "n-newer",
      "n-older",
    ]);
  });

  it("UPDATE antigo não expulsa notificação mais nova quando a página está no limite", async () => {
    service.fetchNotifications.mockResolvedValue([NEWER, OLDER]);
    const { result } = await renderLoaded(2);

    emit({ eventType: "UPDATE", notification: OLDEST });

    expect(result.current.notifications.map((n) => n.id)).toEqual([
      "n-newer",
      "n-older",
    ]);
  });

  it("INSERT atrasado (replay) também respeita a ordem cronológica", async () => {
    const { result } = await renderLoaded();

    emit({
      eventType: "INSERT",
      notification: notification("n-late", "2026-12-17T09:00:00.000Z"),
    });

    expect(result.current.notifications.map((n) => n.id)).toEqual([
      "n-newer",
      "n-late",
    ]);
  });

  it("INSERT realmente novo continua no topo", async () => {
    const { result } = await renderLoaded();

    emit({
      eventType: "INSERT",
      notification: notification("n-fresh", "2026-12-18T11:00:00.000Z"),
    });

    expect(result.current.notifications.map((n) => n.id)).toEqual([
      "n-fresh",
      "n-newer",
    ]);
  });
});
