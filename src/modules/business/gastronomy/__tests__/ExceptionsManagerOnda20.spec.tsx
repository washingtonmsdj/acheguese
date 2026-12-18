import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ExceptionsManager } from "../components/hours/ExceptionsManager";

const mocks = vi.hoisted(() => ({
  setException: vi.fn(),
  deleteException: vi.fn(),
}));

vi.mock("../hooks", () => ({
  useBusinessExceptions: () => ({
    exceptions: [
      {
        id: "exc-1",
        business_id: "biz-1",
        date: "2026-12-25",
        opens_at: null,
        closes_at: null,
        is_closed: true,
        reason: "Natal",
      },
    ],
    isLoading: false,
    setException: mocks.setException,
    deleteException: mocks.deleteException,
    isSettingException: false,
    isDeletingException: false,
  }),
}));

/**
 * Onda 20 (Gastronomia B) — I-E5: o formulário de exceção limpava e fechava
 * ANTES do resultado da mutation (fire-and-forget). Falha = pessoa perde o
 * que digitou e pode achar que salvou. A correção aguarda o resultado:
 * sucesso limpa/fecha; falha preserva formulário e valores com erro visível.
 * Exclusão segue a mesma regra (diálogo só fecha no sucesso).
 */
describe("ExceptionsManager — só limpa/fecha após sucesso", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  const openFormAndFill = () => {
    render(<ExceptionsManager businessId="biz-1" />);
    fireEvent.click(screen.getByRole("button", { name: /Adicionar Exceção/ }));
    fireEvent.change(screen.getByLabelText("Data"), {
      target: { value: "2026-12-31" },
    });
    fireEvent.change(screen.getByLabelText(/Motivo/), {
      target: { value: "Ano Novo" },
    });
  };

  it("falha ao salvar preserva formulário, valores e mostra erro", async () => {
    mocks.setException.mockRejectedValue(new Error("boom"));
    openFormAndFill();

    fireEvent.click(screen.getByRole("button", { name: "Adicionar Exceção" }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByLabelText("Data")).toHaveProperty("value", "2026-12-31");
    expect(screen.getByLabelText(/Motivo/)).toHaveProperty("value", "Ano Novo");
  });

  it("sucesso limpa e fecha o formulário", async () => {
    mocks.setException.mockResolvedValue({ id: "exc-2" });
    openFormAndFill();

    fireEvent.click(screen.getByRole("button", { name: "Adicionar Exceção" }));

    await waitFor(() =>
      expect(screen.queryByLabelText("Data")).toBeNull(),
    );
    fireEvent.click(screen.getByRole("button", { name: /Adicionar Exceção/ }));
    expect(screen.getByLabelText("Data")).toHaveProperty("value", "");
  });

  it("abre==fecha aberto não chama a mutation e mostra erro inline", async () => {
    mocks.setException.mockResolvedValue({ id: "exc-2" });
    openFormAndFill();
    fireEvent.change(screen.getByLabelText("Fecha às"), {
      target: { value: "08:00" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Adicionar Exceção" }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(mocks.setException).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Data")).toHaveProperty("value", "2026-12-31");
  });

  it("falha ao excluir mantém o diálogo aberto p/ tentar de novo", async () => {
    mocks.deleteException.mockRejectedValue(new Error("boom"));
    render(<ExceptionsManager businessId="biz-1" />);

    fireEvent.click(screen.getByRole("button", { name: /Excluir exceção/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Deletar excecao" }));

    await waitFor(() => expect(mocks.deleteException).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "Deletar excecao" })).toBeTruthy();
  });

  it("sucesso ao excluir fecha o diálogo", async () => {
    mocks.deleteException.mockResolvedValue(true);
    render(<ExceptionsManager businessId="biz-1" />);

    fireEvent.click(screen.getByRole("button", { name: /Excluir exceção/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Deletar excecao" }));

    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Deletar excecao" })).toBeNull(),
    );
  });
});
