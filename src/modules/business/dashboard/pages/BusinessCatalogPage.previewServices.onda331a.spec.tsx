import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { BusinessCatalogItem } from "@/core/business/services/businessCatalogService";
import { BusinessCatalogView } from "./BusinessCatalogPage";

const service: BusinessCatalogItem = {
  id: "s1",
  kind: "service",
  name: "Aula de violão",
  description: "",
  price: 80,
  active: true,
  category: "",
  image: null,
  createdAt: "2026-01-01",
};
const product: BusinessCatalogItem = {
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
  const { container } = render(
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
  const preview = container.querySelector(".business-catalog__preview");
  if (!preview) throw new Error("prévia não renderizada");
  return within(preview as HTMLElement);
}

describe("BusinessCatalogView — prévia não promete serviço na página pública (onda331a)", () => {
  it("só serviço ativo: prévia não o exibe e avisa que serviço não aparece na página pública", () => {
    const preview = renderView([service]);
    // O serviço continua gerenciável na lista principal.
    expect(
      screen.getByRole("heading", { name: "Aula de violão" }),
    ).toBeTruthy();
    expect(preview.queryByText("Aula de violão")).toBeNull();
    expect(
      preview.getByText(/1 serviço ativo ainda não aparece na página pública/),
    ).toBeTruthy();
    expect(
      preview.getByText("Nenhum produto ativo na prévia pública."),
    ).toBeTruthy();
  });

  it("produto e serviços ativos: prévia mostra só o produto e conta os serviços fora da página pública", () => {
    const preview = renderView([
      product,
      service,
      { ...service, id: "s2", name: "Aula de piano" },
    ]);
    expect(preview.getByText("Bolo de cenoura")).toBeTruthy();
    expect(preview.queryByText("Aula de violão")).toBeNull();
    expect(preview.queryByText("Aula de piano")).toBeNull();
    expect(
      preview.getByText(
        /2 serviços ativos ainda não aparecem na página pública/,
      ),
    ).toBeTruthy();
  });

  it("sem serviço ativo: prévia do produto intacta, sem aviso de serviço", () => {
    const preview = renderView([product, { ...service, active: false }]);
    expect(preview.getByText("Bolo de cenoura")).toBeTruthy();
    expect(preview.queryByText(/ainda não aparece/)).toBeNull();
    expect(preview.queryByText(/Nenhum .* ativo/)).toBeNull();
  });
});
