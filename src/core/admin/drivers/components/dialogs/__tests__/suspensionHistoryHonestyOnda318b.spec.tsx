import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/shared/components/ui/dialog", () => ({
  Dialog: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogContent: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  DialogDescription: ({ children }: { children: React.ReactNode }) => (
    <p>{children}</p>
  ),
  DialogHeader: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  DialogTitle: ({ children }: { children: React.ReactNode }) => (
    <h2>{children}</h2>
  ),
}));

import { SuspensionHistoryDialog } from "../SuspensionHistoryDialog";

function renderDialog(history: unknown, loading: unknown = false) {
  return render(
    <SuspensionHistoryDialog
      open
      onOpenChange={vi.fn()}
      history={history as never}
      loading={loading as never}
    />,
  );
}

const valid = {
  id: "evt-1",
  action: "suspended",
  reason: "Fraude comprovada",
  admin_name: "Maria Admin",
  created_at: "2026-12-01T10:30:00.000Z",
};

describe("SuspensionHistoryDialog honestidade (onda318b)", () => {
  it("registro válido continua exibido com autor, motivo e data", () => {
    renderDialog([valid]);
    expect(screen.getByText("Suspenso")).toBeTruthy();
    expect(screen.getByText(/Maria Admin/)).toBeTruthy();
    expect(screen.getByText(/Fraude comprovada/)).toBeTruthy();
    expect(screen.queryByText(/Invalid Date/)).toBeNull();
  });

  it("ação desconhecida ou do protótipo não quebra nem vira fato", () => {
    renderDialog([
      { ...valid, id: "evt-2", action: "warning_issued" },
      { ...valid, id: "evt-3", action: "constructor" },
    ]);
    expect(screen.getByText(/indisponível/)).toBeTruthy();
    expect(screen.queryByText("Suspenso")).toBeNull();
    expect(
      screen.queryByText(/Nenhum histórico de suspensão encontrado/),
    ).toBeNull();
  });

  it("data ilegível não exibe Invalid Date nem afirma o registro", () => {
    renderDialog([{ ...valid, created_at: "não-é-data" }]);
    expect(screen.queryByText(/Invalid Date/)).toBeNull();
    expect(screen.getByText(/indisponível/)).toBeTruthy();
  });

  it("autor vazio vira 'não informado' e motivo em branco some", () => {
    renderDialog([{ ...valid, admin_name: "  ", reason: "   " }]);
    expect(screen.getByText(/não informado/)).toBeTruthy();
    expect(screen.queryByText(/Motivo:/)).toBeNull();
  });

  it("duplicado por id não dobra a suspensão e avisa registro oculto", () => {
    renderDialog([valid, { ...valid }]);
    expect(screen.getAllByText("Suspenso")).toHaveLength(1);
    expect(
      screen.getByText(/Alguns registros do histórico não puderam/),
    ).toBeTruthy();
  });

  it("lista não-array é indisponível, nunca histórico vazio", () => {
    renderDialog(null);
    expect(screen.getByText(/indisponível/)).toBeTruthy();
    expect(
      screen.queryByText(/Nenhum histórico de suspensão encontrado/),
    ).toBeNull();
  });

  it("vazio provado continua 'nenhum histórico'; loading string não trava", () => {
    renderDialog([], "false");
    expect(
      screen.getByText(/Nenhum histórico de suspensão encontrado/),
    ).toBeTruthy();
  });
});
