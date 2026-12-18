import { describe, expect, it } from "vitest";

import { areaPath } from "@/app/pages/nordeste/areas";
import {
  FOOD_KINDS,
  FOOD_PLACES,
  openStatus,
  telHref,
  whatsappNumber,
  type OpeningHours,
} from "@/app/pages/nordeste/foodCatalog";
import { CUISINE_TYPES } from "@/core/verticals/gastronomy";
import {
  GASTRONOMY_PUBLIC_ROUTE_SEGMENTS,
  gastronomyPublicRoutes,
} from "@/core/verticals/gastronomy/routes/gastronomyPublicRoutes";

describe("Gastronomia: portal e motor do site numa estrutura só", () => {
  it("a vitrine do portal é a home pública de Gastronomia do motor", () => {
    expect(areaPath("gastronomia")).toBe(gastronomyPublicRoutes.home());
  });

  it("toda categoria do portal aponta para uma culinária do motor", () => {
    for (const kind of Object.values(FOOD_KINDS)) {
      expect(CUISINE_TYPES).toContain(kind.cuisine);
    }
    for (const place of FOOD_PLACES) expect(CUISINE_TYPES).toContain(place.cuisine);
  });

  it("nenhum lugar ocupa um segmento de rota do motor (favoritos, pedidos)", () => {
    const reserved = new Set<string>(Object.values(GASTRONOMY_PUBLIC_ROUTE_SEGMENTS));
    for (const place of FOOD_PLACES) expect(reserved.has(place.slug)).toBe(false);
  });

  it("slugs de lugares são únicos", () => {
    const slugs = FOOD_PLACES.map((p) => p.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("horario que vira a meia-noite segue aberto na madrugada seguinte", () => {
    // 2026-12-12 e sabado; faixa de sexta 18:00-02:00.
    const hours: OpeningHours = { 5: [["18:00", "02:00"]] };
    expect(openStatus(hours, new Date(2026, 11, 12, 1, 0))).toBe("aberto");
    expect(openStatus(hours, new Date(2026, 11, 12, 3, 0))).toBe("fechado");
    // Regra SSOT (onda 15): 00:00-00:00 nao e 24h; 24h canonico e 00:00-23:59.
    expect(openStatus({ 6: [["00:00", "00:00"]] }, new Date(2026, 11, 12, 3, 0))).toBe("fechado");
    expect(openStatus({ 6: [["00:00", "23:59"]] }, new Date(2026, 11, 12, 3, 0))).toBe("aberto");
    // Fronteira inclusiva: minuto do fechamento overnight ainda aberto.
    expect(openStatus(hours, new Date(2026, 11, 12, 2, 0))).toBe("aberto");
    expect(openStatus(hours, new Date(2026, 11, 12, 2, 1))).toBe("fechado");
  });

  it("WhatsApp e telefone aceitam numero com ou sem +55, sem duplicar o pais", () => {
    expect(whatsappNumber("(71) 99605-5390")).toBe("5571996055390");
    expect(whatsappNumber("+55 71 99605-5390")).toBe("5571996055390");
    expect(whatsappNumber("(71) 3248-3595")).toBeNull();
    expect(telHref("+55 (71) 3248-3595")).toBe("tel:+557132483595");
    expect(telHref("(71) 3248-3595")).toBe("tel:+557132483595");
  });
});
