import { render, screen } from "@testing-library/react";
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
  it("destaque e desconto aparecem na lista com o preço que o visitante vê", () => {
    renderView([
      { ...base, featured: true, promotion: true, promotionalPrice: 19.9 },
    ]);

    expect(screen.getByText("Destaque")).toBeTruthy();
    expect(screen.getByText(/25,00/).tagName).toBe("S");
    expect(screen.getByText(/19,90/)).toBeTruthy();
  });

  it("promocional maior que o regular não vira desconto", () => {
    const { container } = renderView([
      { ...base, promotion: true, promotionalPrice: 30 },
    ]);

    expect(container.querySelector("s")).toBeNull();
    expect(screen.queryByText(/30,00/)).toBeNull();
    expect(screen.getByText(/25,00/)).toBeTruthy();
  });

  it("serviço ativo avisa que ainda não aparece na página pública", () => {
    renderView([{ ...base, kind: "service", category: "" }]);

    expect(screen.getByText(/ainda não aparecem na sua página/)).toBeTruthy();
  });

  it("só produto não mostra o aviso de serviço", () => {
    renderView([base]);

    expect(screen.queryByText(/ainda não aparecem na sua página/)).toBeNull();
  });

  it("item sem estado de vitrine não ganha selo inventado", () => {
    renderView([{ ...base, kind: "service", category: "" }]);

    expect(screen.queryByText("Destaque")).toBeNull();
    expect(screen.queryByText("Promoção")).toBeNull();
    expect(screen.getAllByText(/25,00/).length).toBeGreaterThanOrEqual(1);
  });
});
