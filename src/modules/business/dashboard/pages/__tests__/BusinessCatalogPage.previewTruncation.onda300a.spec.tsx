import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { BusinessCatalogView } from "../BusinessCatalogPage";
import type { BusinessCatalogItem } from "@/core/business/services/businessCatalogService";

function item(index: number, active = true): BusinessCatalogItem {
  return {
    id: `p${index}`,
    kind: "product",
    name: `Item ${index}`,
    description: "",
    price: 10,
    active,
    category: "",
    image: null,
    createdAt: `2026-01-0${index}`,
  };
}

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

describe("BusinessCatalogView — prévia declara o corte em 4 (onda300a)", () => {
  it("mais de 4 ativos: declara quantos de quantos, inativos fora da conta", () => {
    const { container } = renderView({
      items: [
        item(1),
        item(2),
        item(3),
        item(4),
        item(5),
        item(6),
        item(7, false),
        item(8, false),
      ],
    });

    expect(
      screen.getByText("Mostrando 4 de 6 produtos ativos nesta prévia."),
    ).toBeInTheDocument();
    expect(
      container.querySelectorAll(".business-catalog__preview li"),
    ).toHaveLength(4);
  });

  it("até 4 ativos: sem alegação de corte", () => {
    renderView({ items: [item(1), item(2), item(3), item(4), item(5, false)] });

    expect(
      screen.getByText("Apenas produtos ativos são mostrados nesta prévia."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Mostrando 4 de/)).not.toBeInTheDocument();
  });

  it("loading não afirma total de ativos a partir de dados não assentados", () => {
    renderView({
      items: [item(1), item(2), item(3), item(4), item(5), item(6)],
      isLoading: true,
    });

    expect(screen.queryByText(/Mostrando 4 de 6/)).not.toBeInTheDocument();
  });

  it("erro não afirma total de ativos a partir de dados não assentados", () => {
    renderView({
      items: [item(1), item(2), item(3), item(4), item(5), item(6)],
      error: "Não foi possível carregar o catálogo.",
    });

    expect(screen.queryByText(/Mostrando 4 de 6/)).not.toBeInTheDocument();
  });
});
