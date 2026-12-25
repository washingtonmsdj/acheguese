import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import CatalogProductCard from "./CatalogProductCard";

const LONG_NAME =
  "Kit completo de manutenção preventiva para ar-condicionado split inverter com higienização profunda";
const LONG_CATEGORY = "Serviços especializados de climatização residencial e comercial";
const LONG_DESCRIPTION =
  "Primeira linha da descrição detalhada do item.\nSegunda linha com condições, prazos e tudo o que o cliente precisa saber antes de pedir.";

function renderCard() {
  return render(
    <CatalogProductCard
      product={{
        id: "item-1",
        name: LONG_NAME,
        description: LONG_DESCRIPTION,
        price: 199.9,
        image_url: null,
        category: LONG_CATEGORY,
        featured: false,
        promotion: false,
      }}
    />,
  );
}

describe("CatalogProductCard — texto integral no catálogo público", () => {
  it("nome longo não é cortado em silêncio (sem truncate, quebra integral)", () => {
    renderCard();
    const name = screen.getByText(LONG_NAME);
    expect(name.className).not.toContain("truncate");
    expect(name.className).toContain("break-words");
  });

  it("categoria longa não é cortada em silêncio (sem truncate)", () => {
    renderCard();
    const category = screen.getByText(LONG_CATEGORY);
    expect(category.className).not.toContain("truncate");
    expect(category.className).toContain("break-words");
  });

  it("descrição longa mantém texto e quebras, sem line-clamp", () => {
    renderCard();
    const description = screen.getByText(
      (_, element) => element?.textContent === LONG_DESCRIPTION,
    );
    expect(description.className).not.toContain("line-clamp");
    expect(description.className).toContain("whitespace-pre-line");
    expect(description.className).toContain("break-words");
  });
});
