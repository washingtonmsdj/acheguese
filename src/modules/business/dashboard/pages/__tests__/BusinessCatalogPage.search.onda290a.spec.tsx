import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { BusinessCatalogView } from "../BusinessCatalogPage";
import type { BusinessCatalogItem } from "@/core/business/services/businessCatalogService";
import { matchesSearchText, normalizeSearchText } from "@/shared/utils/textUtils";

const items: BusinessCatalogItem[] = [
  {
    id: "p1",
    kind: "product",
    name: "Açaí com granola",
    description: "Tigela de 500ml",
    price: 18,
    active: true,
    category: "Sobremesas",
    image: null,
    createdAt: "2026-01-02",
  },
  {
    id: "p2",
    kind: "product",
    name: "Bolo de chocolate",
    description: "Fatia generosa",
    price: 12,
    active: true,
    category: "Doces",
    image: null,
    createdAt: "2026-01-01",
  },
];

function renderView() {
  return render(
    <MemoryRouter>
      <BusinessCatalogView
        showIdentity={false}
        business={{ name: "Padaria Central" }}
        items={items}
        photos={[]}
        onSave={vi.fn(async () => {})}
        onRemove={vi.fn(async () => {})}
      />
    </MemoryRouter>,
  );
}

describe("matchesSearchText (SSOT de busca local)", () => {
  it("ignora acento e caixa dos dois lados", () => {
    expect(normalizeSearchText("  AÇAÍ   São ")).toBe("acai sao");
    expect(matchesSearchText("Açaí com granola", "acai")).toBe(true);
    expect(matchesSearchText("Acai com granola", "açaí")).toBe(true);
  });

  it("multi-termo em qualquer ordem; termo ausente não casa", () => {
    expect(matchesSearchText("Bolo de chocolate", "chocolate bolo")).toBe(true);
    expect(matchesSearchText("Bolo de chocolate", "bolo morango")).toBe(false);
    expect(matchesSearchText("Bolo de chocolate", "   ")).toBe(true);
  });
});

describe("BusinessCatalogView — busca do catálogo (onda 290A)", () => {
  it("buscar sem acento acha o item acentuado, sem afirmar vazio", () => {
    renderView();
    fireEvent.change(
      screen.getByLabelText("Buscar produtos e serviços"),
      { target: { value: "acai" } },
    );
    expect(screen.getByRole("heading", { name: "Açaí com granola" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Bolo de chocolate" })).toBeNull();
    expect(screen.queryByText("Nenhum item encontrado")).toBeNull();
  });

  it("termos fora de ordem e por categoria também encontram", () => {
    renderView();
    const input = screen.getByLabelText("Buscar produtos e serviços");
    fireEvent.change(input, { target: { value: "chocolate bolo" } });
    expect(screen.getByRole("heading", { name: "Bolo de chocolate" })).toBeTruthy();

    fireEvent.change(input, { target: { value: "sobremesas" } });
    expect(screen.getByRole("heading", { name: "Açaí com granola" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Bolo de chocolate" })).toBeNull();
  });

  it("termo inexistente continua vazio honesto", () => {
    renderView();
    fireEvent.change(
      screen.getByLabelText("Buscar produtos e serviços"),
      { target: { value: "pizza" } },
    );
    expect(screen.getByText("Nenhum item encontrado")).toBeTruthy();
  });
});
