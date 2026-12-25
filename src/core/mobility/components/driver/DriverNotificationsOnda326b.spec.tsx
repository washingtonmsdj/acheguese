import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const hookState = vi.hoisted(() => ({
  markAsRead: vi.fn(),
  markAllAsRead: vi.fn(),
  deleteNotification: vi.fn(),
}));

vi.mock("@/core/notifications/useUnifiedNotifications", () => ({
  useUnifiedNotifications: () => ({
    notifications: [
      {
        id: "n1",
        title: "Corrida solicitada",
        message: "Nova corrida perto de voce",
        type: "ride_request",
        read: false,
        created_at: new Date().toISOString(),
      },
    ],
    unreadCount: 1,
    loading: false,
    error: null,
    markAsRead: hookState.markAsRead,
    markAllAsRead: hookState.markAllAsRead,
    deleteNotification: hookState.deleteNotification,
    refresh: vi.fn(),
  }),
}));

const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { error: toastError, success: vi.fn() } }));

import { DriverNotifications } from "./DriverNotifications";

describe("DriverNotifications (onda326b) — falha nunca vira sucesso silencioso", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hookState.markAsRead.mockResolvedValue(true);
    hookState.markAllAsRead.mockResolvedValue(1);
    hookState.deleteNotification.mockResolvedValue(true);
  });

  it("excluir na lista com falha avisa o motorista", async () => {
    hookState.deleteNotification.mockResolvedValue(false);
    render(<DriverNotifications />);
    fireEvent.click(
      screen.getByRole("button", { name: /Excluir notificação/ }),
    );
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
  });

  it("marcar todas como lidas com falha avisa o motorista", async () => {
    hookState.markAllAsRead.mockResolvedValue(null);
    render(<DriverNotifications />);
    fireEvent.click(
      screen.getByRole("button", { name: "Marcar todas como lidas" }),
    );
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
  });

  it("excluir no detalhe com falha mantém o detalhe aberto e avisa", async () => {
    hookState.deleteNotification.mockResolvedValue(false);
    render(<DriverNotifications />);
    fireEvent.click(
      screen.getByRole("button", { name: /Abrir notificação/ }),
    );
    expect(await screen.findByText("Nova corrida perto de voce")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Excluir" }));
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
    expect(screen.getByText("Nova corrida perto de voce")).toBeTruthy();
  });

  it("excluir no detalhe com sucesso fecha o detalhe sem aviso de erro", async () => {
    render(<DriverNotifications />);
    fireEvent.click(
      screen.getByRole("button", { name: /Abrir notificação/ }),
    );
    expect(await screen.findByText("Nova corrida perto de voce")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Excluir" }));
    await waitFor(() =>
      expect(screen.queryByText("Nova corrida perto de voce")).toBeNull(),
    );
    expect(toastError).not.toHaveBeenCalled();
  });

  it("marcar como lida ao abrir com falha avisa o motorista", async () => {
    hookState.markAsRead.mockResolvedValue(false);
    render(<DriverNotifications />);
    fireEvent.click(
      screen.getByRole("button", { name: /Abrir notificação/ }),
    );
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
  });

  it("clique duplo em excluir dispara uma única exclusão", async () => {
    let resolveDelete: (value: boolean) => void = () => {};
    hookState.deleteNotification.mockImplementation(
      () => new Promise<boolean>((resolve) => (resolveDelete = resolve)),
    );
    render(<DriverNotifications />);
    const button = screen.getByRole("button", {
      name: /Excluir notificação/,
    });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(hookState.deleteNotification).toHaveBeenCalledTimes(1);
    resolveDelete(true);
  });
});
