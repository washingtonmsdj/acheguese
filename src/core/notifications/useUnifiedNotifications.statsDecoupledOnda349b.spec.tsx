import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 349B: fetchNotifications usava Promise.all(lista, stats) — a falha
// dos contadores (que a 324B tornou honesta: erro lança, nunca zero)
// derrubava a caixa inteira mesmo com a lista carregada, e a falha da
// lista descartava contadores bons. Lista e stats são leituras
// independentes: cada uma publica o seu resultado e declara o seu erro.

const USER_ID = "11111111-1111-4111-8111-111111111111";

const service = vi.hoisted(() => ({
  fetchNotifications: vi.fn(),
  getStats: vi.fn(),
  createRealtimeChannel: vi.fn(),
  markAsRead: vi.fn(),
  markAllAsRead: vi.fn(),
  deleteNotification: vi.fn(),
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

function notification(id: string) {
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
    created_at: "2026-12-18T10:00:00.000Z",
    deleted_at: null,
  };
}

const STATS = {
  total: 3,
  unread: 2,
  by_type: { system: 3 },
  by_priority: { low: 0, medium: 3, high: 0, urgent: 0 },
};

beforeEach(() => {
  vi.clearAllMocks();
  service.createRealtimeChannel.mockReturnValue({ unsubscribe: vi.fn() });
});

describe("useUnifiedNotifications — lista e stats desacoplados (onda 349B)", () => {
  it("falha dos contadores não apaga a lista carregada e declara statsError", async () => {
    service.fetchNotifications.mockResolvedValue([notification("n1")]);
    service.getStats.mockRejectedValue(new Error("count indisponível"));

    const { result } = renderHook(() =>
      useUnifiedNotifications({ enableRealtime: false, enableToast: false }),
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.notifications.map((n) => n.id)).toEqual(["n1"]);
    expect(result.current.error).toBeNull();
    expect(result.current.statsError).not.toBeNull();
  });

  it("falha da lista não descarta contadores bons, mas mantém o erro da lista", async () => {
    service.fetchNotifications.mockRejectedValue(new Error("lista indisponível"));
    service.getStats.mockResolvedValue(STATS);

    const { result } = renderHook(() =>
      useUnifiedNotifications({ enableRealtime: false, enableToast: false }),
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).not.toBeNull();
    expect(result.current.unreadCount).toBe(2);
    expect(result.current.statsError).toBeNull();
  });

  it("refresh bom depois limpa statsError e adota os contadores", async () => {
    service.fetchNotifications.mockResolvedValue([notification("n1")]);
    service.getStats
      .mockRejectedValueOnce(new Error("count indisponível"))
      .mockResolvedValue(STATS);

    const { result } = renderHook(() =>
      useUnifiedNotifications({ enableRealtime: false, enableToast: false }),
    );

    await waitFor(() => expect(result.current.statsError).not.toBeNull());
    await act(async () => {
      await result.current.refresh();
    });
    expect(result.current.statsError).toBeNull();
    expect(result.current.unreadCount).toBe(2);
    expect(result.current.notifications.map((n) => n.id)).toEqual(["n1"]);
  });
});
