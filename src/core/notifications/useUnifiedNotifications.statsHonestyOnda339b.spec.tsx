import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 339B: stats.by_type/by_priority eram contadores fabricados no cliente.
// getStats (SSOT) só devolve total/unread; os recortes nunca eram semeados
// pelo servidor — nasciam zerados, só subiam em INSERT realtime e só desciam
// em delete local. Com total=10 no servidor, by_type somava 0; após um
// INSERT, somava 1 contra total=11. Contador que não fecha com a fonte é
// número falso publicado na API do hook: sem fonte, não se publica recorte.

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

function notification(id: string, createdAt: string) {
  return {
    id,
    user_id: USER_ID,
    type: "system",
    category: "system",
    title: `N-${id}`,
    message: "msg",
    read: false,
    priority: "high",
    metadata: {},
    created_at: createdAt,
    deleted_at: null,
  };
}

async function renderLoaded() {
  const rendered = renderHook(() =>
    useUnifiedNotifications({ enableToast: false }),
  );
  await waitFor(() => expect(rendered.result.current.loading).toBe(false));
  expect(service.realtimeCallback).not.toBeNull();
  return rendered;
}

describe("useUnifiedNotifications stats honesty (onda 339B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    service.realtimeCallback = null;
    service.fetchNotifications.mockResolvedValue([
      notification("n-1", "2026-12-18T10:00:00.000Z"),
    ]);
    service.getStats.mockResolvedValue({ total: 10, unread: 4 });
    service.createRealtimeChannel.mockImplementation(
      (_userId: string, callback: (change: Change) => void) => {
        service.realtimeCallback = callback;
        return () => undefined;
      },
    );
    service.deleteNotification.mockResolvedValue(undefined);
  });

  it("publica só os contadores com fonte no servidor (total/unread)", async () => {
    const { result } = await renderLoaded();

    expect(result.current.stats).toEqual({ total: 10, unread: 4 });
  });

  it("INSERT realtime ajusta total/unread sem inventar recorte por tipo/prioridade", async () => {
    const { result } = await renderLoaded();

    act(() => {
      service.realtimeCallback?.({
        eventType: "INSERT",
        notification: notification("n-2", "2026-12-18T11:00:00.000Z"),
      });
    });

    expect(result.current.stats).toEqual({ total: 11, unread: 5 });
  });

  it("delete local ajusta total/unread sem recorte fabricado", async () => {
    const { result } = await renderLoaded();

    await act(async () => {
      await result.current.deleteNotification("n-1");
    });

    expect(result.current.stats).toEqual({ total: 9, unread: 3 });
  });
});
