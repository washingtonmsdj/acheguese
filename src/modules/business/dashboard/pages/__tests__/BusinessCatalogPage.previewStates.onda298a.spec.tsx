import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { BusinessCatalogView } from "../BusinessCatalogPage";
import type { BusinessCatalogItem } from "@/core/business/services/businessCatalogService";

const item: BusinessCatalogItem = {
  id: "p1",
  kind: "product",
  name: "Bolo de cenoura",
  description: "Com cobertura",
  price: 25.5,
  active: true,
  category: "Doces",
  image: null,
  createdAt: "2026-01-01",
};

function renderView(props: {
  items: BusinessCatalogItem[];
  isLoading?: boolean;
  error?: string;
}) {
  return render(
    <MemoryRouter>
      <BusinessCatalogView
        showIdentity={false}
        business={{ name: "Padaria Central" }}
        items={props.items}
        isLoading={props.isLoading}
        error={props.error}
        onRetry={vi.fn()}
        onSave={vi.fn(async () => {})}
        onRemove={vi.fn(async () => {})}
      />
    </MemoryRouter>,
  );
}

describe("BusinessCatalogView — contador/prévia em loading/erro (onda298a)", () => {
  it("loading não afirma catálogo vazio no contador nem na prévia", () => {
    const { container } = renderView({ items: [], isLoading: true });

    expect(container.textContent).not.toMatch(/0 itens/);
    expect(
      screen.queryByText("Nenhum item ativo no momento."),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Carregando prévia…")).toBeInTheDocument();
  });

  it("erro não afirma catálogo vazio no contador nem na prévia", () => {
    const { container } = renderView({
      items: [],
      error: "Não foi possível carregar o catálogo.",
    });

    expect(container.textContent).not.toMatch(/0 itens/);
    expect(
      screen.queryByText("Nenhum item ativo no momento."),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText("Prévia indisponível no momento."),
    ).toBeInTheDocument();
  });

  it("catálogo carregado e vazio mantém contador e prévia honestos", () => {
    const { container } = renderView({ items: [] });

    expect(container.textContent).toMatch(/0 itens/);
    expect(
      screen.getByText("Nenhum item ativo no momento."),
    ).toBeInTheDocument();
  });

  it("catálogo carregado com item ativo mostra contador e prévia reais", () => {
    const { container } = renderView({ items: [item] });

    expect(container.textContent).toMatch(/1 item(?!s)/);
    expect(
      screen.queryByText("Nenhum item ativo no momento."),
    ).not.toBeInTheDocument();
    expect(screen.getAllByText("Bolo de cenoura").length).toBeGreaterThan(1);
  });
});
