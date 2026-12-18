import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Notification } from "@/core/notifications";
import { NotificationCenter } from "./NotificationCenter";

const state = vi.hoisted(() => ({
  userId: "u1" as string | null,
  markAllAsRead: vi.fn(),
  deleteNotification: vi.fn(),
}));

vi.mock("@/core/auth/hooks/useAuth", () => ({
  useAuth: () => ({ user: state.userId ? { id: state.userId } : null }),
}));

vi.mock("@/core/notifications/useUnifiedNotifications", () => ({
  useUnifiedNotifications: () => ({
    notifications: [
      {
        id: "n1",
        user_id: state.userId ?? "",
        type: "system",
        category: "system",
        title: "Aviso",
        message: "msg",
        read: false,
        priority: "medium",
        metadata: {},
        created_at: "2026-12-18T00:00:00.000Z",
      },
    ] as Notification[],
    unreadCount: 1,
    loading: false,
    error: null,
    markAsRead: vi.fn(async () => true),
    markAllAsRead: state.markAllAsRead,
    deleteNotification: state.deleteNotification,
    refresh: vi.fn(async () => undefined),
  }),
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe("NotificationCenter — estado de mutação amarrado ao dono (onda 325B)", () => {
  beforeEach(() => {
    state.userId = "u1";
    state.markAllAsRead.mockReset();
    state.deleteNotification.mockReset();
  });

  it("mark-all em voo da conta anterior não trava nem erra na conta nova", async () => {
    const pending = deferred<number | null>();
    state.markAllAsRead.mockReturnValue(pending.promise);

    const { rerender } = render(<NotificationCenter />);
    fireEvent.click(screen.getByRole("button", { name: /Marcar todas como lidas/ }));
    expect(screen.getByRole("button", { name: /Marcando/ })).toBeDisabled();

    state.userId = "u2";
    rerender(<NotificationCenter />);
    // A conta nova não herda o "Marcando..." da anterior.
    expect(
      screen.getByRole("button", { name: /Marcar todas como lidas/ }),
    ).not.toBeDisabled();

    await act(async () => {
      pending.resolve(null);
    });
    // A falha da conta anterior não vira erro na caixa da conta nova.
    expect(
      screen.queryByText(/Não foi possível marcar todas/),
    ).not.toBeInTheDocument();
  });

  it("erro de remoção da conta anterior some ao trocar de conta", async () => {
    state.deleteNotification.mockResolvedValue(false);

    const { rerender } = render(<NotificationCenter />);
    await act(async () => {
      fireEvent.click(screen.getByLabelText("Remover notificação"));
    });
    expect(
      screen.getByText(/Não foi possível remover a notificação/),
    ).toBeInTheDocument();

    state.userId = "u2";
    rerender(<NotificationCenter />);
    expect(
      screen.queryByText(/Não foi possível remover a notificação/),
    ).not.toBeInTheDocument();
  });
});
