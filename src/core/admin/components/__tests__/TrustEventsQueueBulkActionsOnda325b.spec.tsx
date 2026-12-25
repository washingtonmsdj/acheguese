import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { TrustEventsQueueBulkActions } from "../TrustEventsQueueBulkActions";

function renderBulk(reviewingId: string | null, selectedEventsCount = 2) {
  const onBulkReview = vi.fn(async () => {});
  const onBulkAdminAction = vi.fn(async () => {});
  const onConfirmBulkAction = vi.fn();
  render(
    <TrustEventsQueueBulkActions
      selectedEventsCount={selectedEventsCount}
      selectedClassifiedEventsCount={0}
      reviewingId={reviewingId}
      onBulkReview={onBulkReview}
      onBulkAdminAction={onBulkAdminAction}
      onConfirmBulkAction={onConfirmBulkAction}
    />,
  );
  return { onBulkReview, onBulkAdminAction, onConfirmBulkAction };
}

describe("TrustEventsQueueBulkActions (onda 325b)", () => {
  it("bloqueia lote enquanto revisao individual esta em andamento", () => {
    renderBulk("evt-1");
    for (const label of [
      "Em analise",
      "Confirmar",
      "Penalizar",
      "Aviso",
      "Restr. 7d",
      "Restr. 30d",
      "Desbloquear",
    ]) {
      expect(screen.getByRole("button", { name: label })).toBeDisabled();
    }
  });

  it("aviso em lote exige confirmacao antes de aplicar", async () => {
    const { onBulkAdminAction, onConfirmBulkAction } = renderBulk(null);
    fireEvent.click(screen.getByRole("button", { name: "Aviso" }));
    expect(onBulkAdminAction).not.toHaveBeenCalled();
    expect(onConfirmBulkAction).toHaveBeenCalledTimes(1);
    const input = onConfirmBulkAction.mock.calls[0][0];
    expect(input.description).toContain("eventos selecionados");
    await input.run();
    expect(onBulkAdminAction).toHaveBeenCalledWith("warning");
  });

  it("confirmacoes descrevem eventos selecionados, nao perfis selecionados", () => {
    const { onConfirmBulkAction } = renderBulk(null);
    fireEvent.click(screen.getByRole("button", { name: "Restr. 7d" }));
    const input = onConfirmBulkAction.mock.calls[0][0];
    expect(input.description).toContain("eventos selecionados");
    expect(input.description).not.toContain("perfis selecionados");
  });

  it("singular honesto para um evento selecionado", () => {
    renderBulk(null, 1);
    expect(screen.getByText("1 selecionado")).toBeInTheDocument();
  });
});
