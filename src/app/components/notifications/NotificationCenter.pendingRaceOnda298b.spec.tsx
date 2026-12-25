import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Notification } from "@/core/notifications";
import { NotificationCenter } from "./NotificationCenter";

const hookState = vi.hoisted(() => ({
  deleteNotification: vi.fn(),
  markAsRead: vi.fn(),
}));

vi.mock("@/core/notifications/useUnifiedNotifications", () => ({
  useUnifiedNotifications: () => ({
    notifications: [
      {
        id: "n1",
        user_id: "u1",
        type: "system",
        category: "system",
        title: "Primeira",
        message: "msg 1",
        read: true,
        priority: "medium",
        metadata: {},
        created_at: "2026-12-18T00:00:00.000Z",
      },
      {
        id: "n2",
        user_id: "u1",
        type: "system",
        category: "system",
        title: "Segunda",
        message: "msg 2",
        read: true,
        priority: "medium",
        metadata: {},
        created_at: "2026-12-18T00:00:00.000Z",
      },
    ] as Notification[],
    unreadCount: 0,
    loading: false,
    error: null,
    markAsRead: hookState.markAsRead,
    markAllAsRead: vi.fn(async () => 0),
    deleteNotification: hookState.deleteNotification,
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

describe("NotificationCenter — ações pendentes concorrentes (onda 298B)", () => {
  beforeEach(() => {
    hookState.deleteNotification.mockReset();
    hookState.markAsRead.mockReset();
  });

  it("remover duas notificações em voo mantém ambas desabilitadas até cada uma concluir", async () => {
    const first = deferred<boolean>();
    const second = deferred<boolean>();
    hookState.deleteNotification.mockImplementation((id: string) =>
      id === "n1" ? first.promise : second.promise,
    );

    render(<NotificationCenter />);
    const [removeFirst, removeSecond] =
      screen.getAllByLabelText("Remover notificação");

    fireEvent.click(removeFirst);
    expect(removeFirst).toBeDisabled();

    fireEvent.click(removeSecond);
    // A segunda ação não pode reabilitar a primeira ainda em voo
    // (senão o mesmo item pode ser removido duas vezes).
    expect(removeFirst).toBeDisabled();
    expect(removeSecond).toBeDisabled();

    await act(async () => {
      first.resolve(true);
    });
    // Concluir a primeira não pode liberar a segunda ainda em voo.
    expect(removeSecond).toBeDisabled();

    await act(async () => {
      second.resolve(true);
    });
    expect(removeFirst).not.toBeDisabled();
    expect(removeSecond).not.toBeDisabled();
    expect(hookState.deleteNotification).toHaveBeenCalledTimes(2);
  });
});
