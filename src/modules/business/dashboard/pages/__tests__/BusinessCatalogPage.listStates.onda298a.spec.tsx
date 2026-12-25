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

describe("BusinessCatalogView — carregando e erro não são catálogo vazio (onda298a)", () => {
  const EMPTY = "Seu catálogo começa aqui";

  it("carregando não afirma catálogo vazio", () => {
    const { container } = renderView({ items: [], isLoading: true });
    expect(container.textContent).not.toMatch(/0 itens/);
    expect(screen.queryByText(EMPTY)).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Carregando catálogo…");
  });

  it("erro não afirma catálogo vazio", () => {
    const { container } = renderView({ items: [], error: "Falha de rede" });
    expect(container.textContent).not.toMatch(/0 itens/);
    expect(screen.queryByText(EMPTY)).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("leitura concluída sem itens convida a começar", () => {
    renderView({ items: [] });
    expect(screen.getByText(EMPTY)).toBeInTheDocument();
  });

  it("com itens, conta o que está na lista", () => {
    const { container } = renderView({ items: [item] });
    expect(container.textContent).toMatch(/1 item(?!s)/);
    expect(screen.queryByText(EMPTY)).not.toBeInTheDocument();
  });
});
