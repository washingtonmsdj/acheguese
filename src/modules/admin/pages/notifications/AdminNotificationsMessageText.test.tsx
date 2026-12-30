import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AdminNotificationRecord } from "@/core/admin/services/AdminNotificationsService";
import { AdminNotificationDetailDialog } from "./AdminNotificationDetailDialog";
import { AdminNotificationsQueue } from "./AdminNotificationsQueue";

function makeNotification(message: string): AdminNotificationRecord {
  return {
    id: "notif-1",
    user_id: "user-1",
    type: "system",
    category: "system",
    title: "Pedido",
    message,
    read: false,
    priority: "normal",
    metadata: {},
    created_at: "2026-12-18T10:00:00.000Z",
    deleted_at: null,
  } as AdminNotificationRecord;
}

describe("painel de notificações — texto da mensagem", () => {
  it("fila mostra a mensagem real mesmo sem acento nem palavra-chave de erro", () => {
    const notification = makeNotification("Seu pedido saiu para entrega");
    render(
      <AdminNotificationsQueue
        notifications={{ data: [notification], total: 1, page: 1, totalPages: 1 }}
        isLoading={false}
        isError={false}
        onRetry={vi.fn()}
        onPageChange={vi.fn()}
        onSelectNotification={vi.fn()}
      />,
    );
    expect(screen.getByText("Seu pedido saiu para entrega")).toBeTruthy();
    expect(screen.queryByText("Sem mensagem")).toBeNull();
  });

  it("detalhe mostra a mensagem real, sem reescrever como erro de conexão", () => {
    const notification = makeNotification("O timeout do cupom termina hoje");
    render(<AdminNotificationDetailDialog notification={notification} onClose={vi.fn()} />);
    expect(screen.getByText("O timeout do cupom termina hoje")).toBeTruthy();
  });

  it("mensagem vazia continua honesta: Sem mensagem", () => {
    const notification = makeNotification("   ");
    render(<AdminNotificationDetailDialog notification={notification} onClose={vi.fn()} />);
    expect(screen.getByText("Sem mensagem")).toBeTruthy();
  });
});
