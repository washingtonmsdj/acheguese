import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import CatalogBusinessCard from "../CatalogBusinessCard";

const longName =
  "Distribuidora de Bebidas e Conveniência do Bairro São Cristóvão e Região Metropolitana";
const longCategory = "mercado";
const longNeighborhood = "São Cristóvão — região do Largo da Madragoa";
const longDescription =
  "Atendemos encomendas para festas e eventos com entrega programada.\n" +
  "Trabalhamos com bebidas geladas, gelo, carvão e itens de conveniência todos os dias, " +
  "inclusive feriados, com pedidos pelo balcão ou por mensagem.";

describe("CatalogBusinessCard — texto integral (onda 336A)", () => {
  it("nome, categoria, bairro e descrição longos não são cortados em silêncio", () => {
    render(
      <CatalogBusinessCard
        biz={{
          name: longName,
          category: longCategory,
          logo: null,
          capa: null,
          neighborhood: longNeighborhood,
          description: longDescription,
        }}
      />,
    );

    const heading = screen.getByRole("heading", { name: longName });
    expect(heading.className).not.toContain("truncate");
    expect(heading.className).toContain("break-words");

    const categoryLine = screen.getByText(
      `Mercados • ${longNeighborhood}`,
    );
    expect(categoryLine.className).not.toContain("truncate");
    expect(categoryLine.className).toContain("break-words");

    const description = screen.getByText(/Atendemos encomendas/);
    expect(description.className).not.toContain("line-clamp");
    expect(description.className).toContain("break-words");
    expect(description.className).toContain("whitespace-pre-line");
    expect(description.textContent).toBe(longDescription);
  });

  it("empresa curta mantém nome, categoria e descrição", () => {
    render(
      <CatalogBusinessCard
        biz={{
          name: "Padaria Sol",
          category: "Padaria",
          logo: null,
          capa: null,
          neighborhood: "Centro",
          description: "Pães e bolos.",
        }}
      />,
    );

    expect(screen.getByRole("heading", { name: "Padaria Sol" })).toBeTruthy();
    expect(screen.getByText("Gastronomia • Centro")).toBeTruthy();
    expect(screen.getByText("Pães e bolos.")).toBeTruthy();
  });
});
