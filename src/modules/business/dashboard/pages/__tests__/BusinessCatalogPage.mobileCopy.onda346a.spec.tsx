import { readFileSync } from "node:fs";
import { join } from "node:path";

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { BusinessCatalogView } from "../BusinessCatalogPage";
import type { BusinessCatalogItem } from "@/core/business/services/businessCatalogService";

const item: BusinessCatalogItem = {
  id: "p1",
  kind: "product",
  name: "Suco de açaí",
  description: "Servido bem gelado, sem açúcar.",
  price: 12,
  active: true,
  category: "Bebidas",
  image: null,
  createdAt: "2026-01-02T00:00:00.000Z",
};

function catalogCss() {
  return readFileSync(
    join(
      process.cwd(),
      "src/modules/business/dashboard/pages/BusinessCatalogPage.css",
    ),
    "utf8",
  );
}

function mobileBlock(css: string) {
  const start = css.indexOf("@media (max-width: 767px)");
  expect(start).toBeGreaterThanOrEqual(0);
  return css.slice(start);
}

describe("catálogo do gestor — descrição/categoria visíveis no mobile (onda346a)", () => {
  it("busca casa descrição/categoria e a lista mostra os dois campos", () => {
    render(
      <BusinessCatalogView
        showIdentity={false}
        business={{ name: "Loja Central" }}
        items={[item]}
        onSave={vi.fn(async () => {})}
        onRemove={vi.fn(async () => {})}
      />,
    );

    fireEvent.change(
      screen.getByLabelText("Buscar produtos e serviços"),
      { target: { value: "gelado" } },
    );

    expect(
      screen.getByRole("heading", { name: "Suco de açaí" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Servido bem gelado, sem açúcar."),
    ).toBeInTheDocument();
    expect(screen.getByText(/Produto · Bebidas/)).toBeInTheDocument();
  });

  it("CSS mobile não esconde descrição nem tipo/categoria da lista", () => {
    const mobile = mobileBlock(catalogCss());

    expect(mobile).not.toMatch(
      /\.business-catalog__copy\s*>\s*p\s*\{[^}]*display:\s*none/,
    );
    expect(mobile).not.toMatch(
      /\.business-catalog__copy\s*>\s*span\s*\{[^}]*display:\s*none/,
    );
  });

  it("descrição segue compacta em 2 linhas fora do mobile", () => {
    expect(catalogCss()).toMatch(
      /\.business-catalog__copy p \{[^}]*-webkit-line-clamp:\s*2/,
    );
  });
});
