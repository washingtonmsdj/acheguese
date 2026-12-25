import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 285B (resíduo 283B): markAllAsRead zerava o badge e marcava a
// lista inteira como lida ignorando o ack numérico do RPC. Ack parcial,
// zero ou chegada durante o voo viravam "tudo lido" falso. Agora badge e
// lista só andam conforme o ack real; erro preserva estado + retry.

const mocks = vi.hoisted(() => ({
  user: { id: "user-1" } as { id: string } | null,
  fetchNotifications: vi.fn(),
  getStats: vi.fn(),
  createRealtimeChannel: vi.fn(),
  markAllAsRead: vi.fn(),
  realtimeCallback: null as
    | ((change: { eventType: string; notification: unknown }) => void)
    | null,
}));

vi.mock("@/core/auth/hooks/useAuth", () => ({
  useAuth: () => ({ user: mocks.user }),
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), info: vi.fn() },
}));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn() }),
}));
vi.mock("./services/NotificationService", () => ({
  notificationService: {
    fetchNotifications: mocks.fetchNotifications,
    getStats: mocks.getStats,
    createRealtimeChannel: mocks.createRealtimeChannel,
    markAsRead: vi.fn(),
    markAllAsRead: mocks.markAllAsRead,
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

const loaded = [
  notification("id-2", "2026-12-18T02:00:00.000Z"),
  notification("id-1", "2026-12-18T01:00:00.000Z"),
];

async function renderLoaded(unread: number) {
  mocks.fetchNotifications.mockResolvedValue(loaded);
  mocks.getStats.mockResolvedValue({ total: unread, unread });
  const view = renderHook(() =>
    useUnifiedNotifications({ enableToast: false }),
  );
  await waitFor(() => expect(view.result.current.loading).toBe(false));
  expect(view.result.current.unreadCount).toBe(unread);
  return view;
}

describe("useUnifiedNotifications markAllAsRead conforme ack (onda 285B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.user = { id: "user-1" };
    mocks.realtimeCallback = null;
    mocks.createRealtimeChannel.mockImplementation(
      (_userId: string, callback: typeof mocks.realtimeCallback) => {
        mocks.realtimeCallback = callback;
        return () => undefined;
      },
    );
  });

  it("ack parcial subtrai só o confirmado do badge, sem zerar", async () => {
    const { result } = await renderLoaded(5);
    mocks.markAllAsRead.mockResolvedValue(2);

    await act(async () => {
      await expect(result.current.markAllAsRead()).resolves.toBe(2);
    });

    // 5 - 2 confirmados = 3 restantes (páginas não carregadas/chegadas).
    expect(result.current.unreadCount).toBe(3);
    // Ack cobre as 2 carregadas: elas reconciliam como lidas.
    expect(result.current.notifications.every((n) => n.read)).toBe(true);
    expect(result.current.markAllAsReadError).toBeNull();
  });

  it("ack zero não zera badge nem finge a lista lida", async () => {
    const { result } = await renderLoaded(3);
    mocks.markAllAsRead.mockResolvedValue(0);

    await act(async () => {
      await expect(result.current.markAllAsRead()).resolves.toBe(0);
    });

    expect(result.current.unreadCount).toBe(3);
    expect(result.current.notifications.every((n) => !n.read)).toBe(true);
  });

  it("ack menor que as carregadas não marca nenhuma como lida (não sabe quais)", async () => {
    const { result } = await renderLoaded(2);
    mocks.markAllAsRead.mockResolvedValue(1);

    await act(async () => {
      await expect(result.current.markAllAsRead()).resolves.toBe(1);
    });

    expect(result.current.unreadCount).toBe(1);
    expect(result.current.notifications.every((n) => !n.read)).toBe(true);
  });

  it("ack total zera o badge", async () => {
    const { result } = await renderLoaded(2);
    mocks.markAllAsRead.mockResolvedValue(2);

    await act(async () => {
      await expect(result.current.markAllAsRead()).resolves.toBe(2);
    });

    expect(result.current.unreadCount).toBe(0);
    expect(result.current.notifications.every((n) => n.read)).toBe(true);
  });

  it("erro preserva badge/lista, expõe markAllAsReadError e retry reconcilia", async () => {
    const { result } = await renderLoaded(2);
    mocks.markAllAsRead
      .mockRejectedValueOnce(new Error("rede caiu"))
      .mockResolvedValueOnce(2);

    await act(async () => {
      await expect(result.current.markAllAsRead()).resolves.toBeNull();
    });
    expect(result.current.unreadCount).toBe(2);
    expect(result.current.notifications.every((n) => !n.read)).toBe(true);
    expect(result.current.markAllAsReadError).not.toBeNull();

    await act(async () => {
      await expect(result.current.markAllAsRead()).resolves.toBe(2);
    });
    expect(result.current.unreadCount).toBe(0);
    expect(result.current.markAllAsReadError).toBeNull();
  });

  it("chegada realtime durante o voo não é marcada lida nem some do badge", async () => {
    const { result } = await renderLoaded(2);
    let resolveAck: (count: number) => void = () => undefined;
    mocks.markAllAsRead.mockReturnValue(
      new Promise<number>((resolve) => {
        resolveAck = resolve;
      }),
    );

    let pending: Promise<number | null> | undefined;
    act(() => {
      pending = result.current.markAllAsRead();
    });
    // Nova notificação chega enquanto o RPC está em voo: o RPC não a
    // alcançou, então o ack (2) não pode apagá-la.
    act(() => {
      mocks.realtimeCallback?.({
        eventType: "INSERT",
        notification: notification("id-3", "2026-12-18T03:00:00.000Z"),
      });
    });
    expect(result.current.unreadCount).toBe(3);

    await act(async () => {
      resolveAck(2);
      await expect(pending).resolves.toBe(2);
    });

    expect(result.current.unreadCount).toBe(1);
    const arrived = result.current.notifications.find((n) => n.id === "id-3");
    expect(arrived?.read).toBe(false);
    expect(
      result.current.notifications
        .filter((n) => n.id !== "id-3")
        .every((n) => n.read),
    ).toBe(true);
  });

  it("chamadas concorrentes compartilham um voo (ack subtraído uma vez)", async () => {
    const { result } = await renderLoaded(2);
    mocks.markAllAsRead.mockResolvedValue(2);

    await act(async () => {
      const [a, b] = await Promise.all([
        result.current.markAllAsRead(),
        result.current.markAllAsRead(),
      ]);
      expect(a).toBe(2);
      expect(b).toBe(2);
    });

    expect(mocks.markAllAsRead).toHaveBeenCalledTimes(1);
    expect(result.current.unreadCount).toBe(0);
  });
});
