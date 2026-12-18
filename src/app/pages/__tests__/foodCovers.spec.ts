import { describe, expect, it } from "vitest";

import { FOOD_KINDS } from "@/app/pages/nordeste/foodCatalog";
import { foodCover } from "@/app/pages/nordeste/foodCovers";

const semAcentoMinuscula = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

describe("capa de gastronomia segue o foodKind (SSOT)", () => {
  it("toda categoria tem capa e a variante sem acento/caixa usa a mesma", () => {
    for (const category of Object.keys(FOOD_KINDS)) {
      expect(foodCover(category), category).toBeTruthy();
      expect(foodCover(semAcentoMinuscula(category)), category).toBe(
        foodCover(category),
      );
      expect(foodCover(`  ${category.toUpperCase()}  `), category).toBe(
        foodCover(category),
      );
    }
  });

  it("categoria desconhecida cai na capa de Outros, igual ao foodKind", () => {
    expect(foodCover("categoria que nao existe")).toBe(foodCover("Outros"));
    expect(foodCover("")).toBe(foodCover("Outros"));
  });
});
