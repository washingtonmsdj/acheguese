import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { BusinessCatalogItem } from "@/core/business/services/businessCatalogService";
import { BusinessCatalogView } from "./BusinessCatalogPage";

const base: BusinessCatalogItem = {
  id: "p1",
  kind: "product",
  name: "Bolo de cenoura",
  description: "",
  price: 25,
  active: true,
  category: "Doces",
  image: null,
  createdAt: "2026-01-02",
};

function renderView(items: BusinessCatalogItem[]) {
  return render(
    <MemoryRouter>
      <BusinessCatalogView
        showIdentity={false}
        business={{ name: "Loja" }}
        items={items}
        onSave={vi.fn(async () => {})}
        onRemove={vi.fn(async () => {})}
      />
    </MemoryRouter>,
  );
}

describe("BusinessCatalogView — estado de vitrine visível ao gestor (onda334a)", () => {
  it("destaque + promoção válida aparecem na lista e a prévia mostra o preço promocional", () => {
    renderView([
      { ...base, featured: true, promotion: true, promotionalPrice: 19.9 },
    ]);

    expect(screen.getByText("Destaque")).toBeTruthy();
    expect(screen.getByText("Promoção")).toBeTruthy();
    // Lista: promocional em vigor + regular riscado.
    const regular = screen.getByText(/25,00/);
    expect(regular.className).toContain("line-through");
    // Lista e prévia concordam no preço que o visitante vê.
    expect(screen.getAllByText(/19,90/).length).toBeGreaterThanOrEqual(2);
  });

  it("promocional >= regular não anuncia promoção nem eleva o preço da prévia", () => {
    const { container } = renderView([
      { ...base, promotion: true, promotionalPrice: 30 },
    ]);

    expect(screen.queryByText("Promoção")).toBeNull();
    expect(screen.queryByText(/30,00/)).toBeNull();
    const preview = container.querySelector(".business-catalog__preview");
    expect(preview).toBeTruthy();
    expect(within(preview as HTMLElement).getByText(/25,00/)).toBeTruthy();
  });

  it("item sem estado de vitrine não ganha selo inventado", () => {
    renderView([{ ...base, kind: "service", category: "" }]);

    expect(screen.queryByText("Destaque")).toBeNull();
    expect(screen.queryByText("Promoção")).toBeNull();
    expect(screen.getAllByText(/25,00/).length).toBeGreaterThanOrEqual(1);
  });
});
