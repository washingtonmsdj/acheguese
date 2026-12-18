import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { TrustEventsQueueFilters } from "../TrustEventsQueueFilters";

const baseProps = {
  contextCounts: {
    all: 10,
    order: 4,
    ride: 3,
    delivery: 2,
    classified: 1,
    service: 0,
    community: 0,
  },
  contextFilter: "all" as const,
  lockContextFilter: false,
  onlyOpenEvents: true,
  lockOnlyOpenEvents: false,
  onlyClassifiedCommentReports: false,
  lockOnlyClassifiedCommentReports: false,
  criticalClassifiedEvents: 2,
  openClassifiedCommentReports: 1,
  selectedEventsCount: 0,
  filteredEventsCount: 10,
  onContextFilterChange: vi.fn(),
  onOnlyOpenEventsChange: vi.fn(),
  onOnlyClassifiedCommentReportsChange: vi.fn(),
  onToggleSelectAllFiltered: vi.fn(),
};

describe("TrustEventsQueueFilters (onda 348A)", () => {
  it("filtros travados continuam visíveis (contexto, pendentes, denúncias)", () => {
    render(
      <TrustEventsQueueFilters
        {...baseProps}
        contextFilter="classified"
        lockContextFilter
        lockOnlyOpenEvents
        onlyClassifiedCommentReports
        lockOnlyClassifiedCommentReports
      />,
    );
    expect(screen.getByText(/Contexto fixo: Classificados/)).toBeInTheDocument();
    expect(screen.getByText(/Apenas pendentes \(fixo\)/)).toBeInTheDocument();
    expect(
      screen.getByText(/Apenas denuncias de comentario \(fixo\)/),
    ).toBeInTheDocument();
  });

  it("contagem inválida/ausente vira —, nunca zero/NaN inventado", () => {
    render(
      <TrustEventsQueueFilters
        {...baseProps}
        contextCounts={
          { ...baseProps.contextCounts, order: Number.NaN, ride: -3 } as never
        }
        criticalClassifiedEvents={Number.NaN}
        openClassifiedCommentReports={-1}
      />,
    );
    expect(screen.getByText(/Classificados graves: —/)).toBeInTheDocument();
    expect(
      screen.getByText(/Denuncias de comentarios abertas: —/),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Pedidos \(—\)/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Corridas \(—\)/ })).toBeInTheDocument();
    expect(screen.queryByText(/NaN|-3|-1/)).not.toBeInTheDocument();
  });

  it("selecionar todos diz o estado real e desabilita sem filtrados", () => {
    const { rerender } = render(
      <TrustEventsQueueFilters
        {...baseProps}
        selectedEventsCount={10}
        filteredEventsCount={10}
      />,
    );
    const clear = screen.getByRole("button", { name: /Limpar selecao \(10\)/ });
    expect(clear).toHaveAttribute("aria-pressed", "true");

    rerender(
      <TrustEventsQueueFilters
        {...baseProps}
        selectedEventsCount={0}
        filteredEventsCount={0}
      />,
    );
    expect(
      screen.getByRole("button", { name: /Selecionar todos \(0 de 0\)/ }),
    ).toBeDisabled();
  });

  it("seleção inconsistente (selecionados > filtrados) não finge selecionar todos", () => {
    render(
      <TrustEventsQueueFilters
        {...baseProps}
        selectedEventsCount={12}
        filteredEventsCount={10}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/Selecao inconsistente/);
    expect(
      screen.getByRole("button", { name: /Selecionar todos/ }),
    ).toBeDisabled();
  });

  it("contexto fora do contrato é dito, nenhum botão fingido ativo", () => {
    render(
      <TrustEventsQueueFilters
        {...baseProps}
        contextFilter={"housing" as never}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      /Contexto desconhecido: housing/,
    );
    for (const button of screen.getAllByRole("button")) {
      if (/Todos|Pedidos|Corridas/.test(button.textContent ?? "")) {
        expect(button).toHaveAttribute("aria-pressed", "false");
      }
    }
  });

  it("botão de contexto ativo expõe aria-pressed", () => {
    render(<TrustEventsQueueFilters {...baseProps} contextFilter="order" />);
    expect(screen.getByRole("button", { name: /Pedidos \(4\)/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: /Todos \(10\)/ })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });
});
