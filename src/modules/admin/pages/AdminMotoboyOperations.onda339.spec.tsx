import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const service = vi.hoisted(() => ({
  listDeliveries: vi.fn(),
  listStatsRows: vi.fn(),
  cancelOperational: vi.fn(),
  redispatch: vi.fn(),
  canCancelOperational: vi.fn(() => true),
  canRedispatch: vi.fn(() => true),
}));

vi.mock("@/core/admin/services/AdminMotoboyOperationsService", () => ({
  AdminMotoboyOperationsService: service,
}));
vi.mock("@/core/admin/hooks/useAdminGuard", () => ({
  useAdminGuard: () => ({ canModerate: true, isChecking: false }),
}));
vi.mock("@/shared/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

import AdminMotoboyOperations from "./AdminMotoboyOperations";

const delivery = {
  id: "entrega-12345678",
  status: "driver_assigned",
  source_type: "business",
  source_id: "loja-1",
  recipient_name: "Maria",
  package_size: "medio",
  suggested_price: 1500,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  driver_profile_id: "motoboy-1",
  pickup_location_id: null,
  delivery_notes: null,
  failed_delivery_reason: null,
};

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.clearAllMocks();
  service.canCancelOperational.mockReturnValue(true);
  service.canRedispatch.mockReturnValue(true);
  service.listDeliveries.mockResolvedValue({
    deliveries: [delivery],
    windowLimit: 100,
    hasMore: false,
  });
  service.listStatsRows.mockResolvedValue([{ status: "driver_assigned" }]);
});

describe("AdminMotoboyOperations onda339", () => {
  it("recusa do servidor mantem dialogo, alvo e motivo; sucesso fecha", async () => {
    service.cancelOperational
      .mockRejectedValueOnce(new Error("recusado"))
      .mockResolvedValueOnce(undefined);
    render(<AdminMotoboyOperations />);
    fireEvent.click(await screen.findByRole("button", { name: "Cancelar" }));
    const reason = await screen.findByPlaceholderText(
      "Motivo do cancelamento operacional",
    );
    fireEvent.change(reason, { target: { value: "cliente desistiu" } });
    fireEvent.click(
      screen.getByRole("button", { name: /Confirmar Cancelamento/ }),
    );

    await waitFor(() =>
      expect(service.cancelOperational).toHaveBeenCalledTimes(1),
    );
    // Dialogo continua aberto com o motivo, pronto para nova tentativa.
    expect(
      screen.getByPlaceholderText("Motivo do cancelamento operacional"),
    ).toHaveValue("cliente desistiu");

    fireEvent.click(
      screen.getByRole("button", { name: /Confirmar Cancelamento/ }),
    );
    await waitFor(() =>
      expect(
        screen.queryByPlaceholderText("Motivo do cancelamento operacional"),
      ).not.toBeInTheDocument(),
    );
    expect(service.cancelOperational).toHaveBeenLastCalledWith(
      delivery.id,
      "cliente desistiu",
    );
  });

  it("Esc nao fecha nem edita motivo durante cancelamento em voo", async () => {
    const pending = deferred<void>();
    service.cancelOperational.mockReturnValue(pending.promise);
    render(<AdminMotoboyOperations />);
    fireEvent.click(await screen.findByRole("button", { name: "Cancelar" }));
    const reason = await screen.findByPlaceholderText(
      "Motivo do cancelamento operacional",
    );
    fireEvent.change(reason, { target: { value: "sem contato" } });
    fireEvent.click(
      screen.getByRole("button", { name: /Confirmar Cancelamento/ }),
    );

    await waitFor(() => expect(reason).toBeDisabled());
    fireEvent.keyDown(document, { key: "Escape" });
    expect(
      screen.getByPlaceholderText("Motivo do cancelamento operacional"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Voltar" })).toBeDisabled();

    pending.resolve();
    await waitFor(() =>
      expect(
        screen.queryByPlaceholderText("Motivo do cancelamento operacional"),
      ).not.toBeInTheDocument(),
    );
  });

  it("clique duplo em Reencaminhar dispara uma unica vez", async () => {
    const pending = deferred<void>();
    service.redispatch.mockReturnValue(pending.promise);
    render(<AdminMotoboyOperations />);
    const button = await screen.findByRole("button", { name: "Reencaminhar" });
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(button).toBeDisabled());
    expect(service.redispatch).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
    pending.resolve();
    await waitFor(() => expect(button).not.toBeDisabled());
  });

  it("erro de recarga mantem fila provada e retry limpa o erro", async () => {
    render(<AdminMotoboyOperations />);
    expect(await screen.findByText("Maria")).toBeInTheDocument();

    service.listDeliveries.mockRejectedValueOnce(new Error("rede"));
    fireEvent.click(screen.getByRole("button", { name: /Atualizar/ }));
    expect(
      await screen.findByText(/ultima leitura provada/),
    ).toBeInTheDocument();
    expect(screen.getByText("Maria")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /Tentar novamente/ }),
    );
    await waitFor(() =>
      expect(screen.queryByText(/ultima leitura provada/)).not.toBeInTheDocument(),
    );
    expect(screen.getByText("Maria")).toBeInTheDocument();
  });

  it("erro inicial oferece retry e recupera a fila", async () => {
    service.listDeliveries
      .mockRejectedValueOnce(new Error("rede"))
      .mockResolvedValue({
        deliveries: [delivery],
        windowLimit: 100,
        hasMore: false,
      });
    render(<AdminMotoboyOperations />);
    fireEvent.click(
      await screen.findByRole("button", { name: /Tentar novamente/ }),
    );
    expect(await screen.findByText("Maria")).toBeInTheDocument();
  });
});
