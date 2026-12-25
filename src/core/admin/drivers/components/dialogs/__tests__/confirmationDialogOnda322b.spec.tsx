/**
 * Onda 322B — mobilidade2 (admin/moderação: confirmação única)
 *
 * `processing` só vira true num render posterior ao clique: duplo
 * clique disparava suspender/reativar duas vezes (dois eventos de
 * moderação), e fechar durante o processamento deixava a mutação
 * órfã — ao concluir, o pai fechava o dialog então aberto, inclusive
 * o de outro motorista. Sem título/descrição, confirmava às cegas.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ConfirmationDialog } from "../ConfirmationDialog";

function renderDialog(patch: Record<string, unknown> = {}) {
  const onConfirm = vi.fn();
  const onOpenChange = vi.fn();
  const props = {
    open: true,
    onOpenChange,
    title: "Suspender motorista",
    description: "Tem certeza que deseja suspender Ana Souza?",
    onConfirm,
    variant: "destructive" as const,
    processing: false,
    ...patch,
  };
  const view = render(<ConfirmationDialog {...props} />);
  return { onConfirm, onOpenChange, props, ...view };
}

describe("ConfirmationDialog (onda322b)", () => {
  it("confirma uma única vez por abertura, mesmo com cliques repetidos", () => {
    const { onConfirm } = renderDialog();
    const confirm = screen.getByRole("button", { name: "Confirmar" });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(confirm).toBeDisabled();
  });

  it("rearma a confirmação numa nova abertura", () => {
    const { onConfirm, props, rerender } = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    rerender(<ConfirmationDialog {...props} open={false} />);
    rerender(<ConfirmationDialog {...props} open />);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });

  it("não fecha nem confirma enquanto processa", () => {
    const { onConfirm, onOpenChange } = renderDialog({ processing: true });
    expect(screen.getByRole("button", { name: /Processando/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("cancela normalmente sem processar", () => {
    const { onOpenChange, onConfirm } = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it.each([
    ["título vazio", { title: "  " }],
    ["descrição vazia", { description: "" }],
    ["título fora do contrato", { title: undefined }],
    ["descrição fora do contrato", { description: null }],
  ])("não confirma às cegas: %s", (_label, patch) => {
    const { onConfirm } = renderDialog(patch);
    const confirm = screen.getByRole("button", { name: "Confirmar" });
    expect(confirm).toBeDisabled();
    fireEvent.click(confirm);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByText("Confirmação indisponível")).toBeInTheDocument();
  });

  it("variante fora do contrato cai no padrão, sem quebrar", () => {
    const { onConfirm } = renderDialog({ variant: "constructor" });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
