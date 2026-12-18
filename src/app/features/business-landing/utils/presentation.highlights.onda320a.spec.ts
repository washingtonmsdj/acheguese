import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Business } from "../sections/types";
import { buildBusinessHighlights } from "./presentation";

function business(id: string, overrides: Partial<Business> = {}): Business {
  return {
    id,
    name: id,
    category: "Outros",
    rating: 4,
    reviews: 0,
    distance: "N/A",
    walkTime: "N/A",
    description: "",
    tags: [],
    premium: false,
    isOpen: false,
    neighborRecs: 0,
    favoritesCount: 0,
    lastVisit: "",
    coords: { lat: 0, lng: 0 },
    ...overrides,
  };
}

describe("buildBusinessHighlights fail-closed (onda 320A empresas1)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-18T12:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("sem recomendação, sem verificação e sem cadastro recente não inventa destaque", () => {
    const highlights = buildBusinessHighlights([
      business("a", { createdAt: "2020-01-01T00:00:00Z" }),
      business("b"),
      business("c", { createdAt: "data-invalida" }),
    ]);
    expect(highlights).toEqual([]);
  });

  it("empresa única sem prova não vira 'Mais recomendada'", () => {
    expect(buildBusinessHighlights([business("solo")])).toEqual([]);
  });

  it("rótulos só com prova: recomendada >0, verificada true, nova dentro da janela", () => {
    const highlights = buildBusinessHighlights([
      business("rec", { neighborRecs: 3 }),
      business("ver", { is_verified: true }),
      business("nova", { createdAt: "2026-12-01T00:00:00Z" }),
      business("velha", { createdAt: "2025-01-01T00:00:00Z" }),
      business("futura", { createdAt: "2027-06-01T00:00:00Z" }),
    ]);
    expect(highlights.map((h) => [h.label, h.business.id])).toEqual([
      ["Mais recomendada", "rec"],
      ["Verificada", "ver"],
      ["Nova no bairro", "nova"],
    ]);
  });

  it("contagem inválida (NaN/Infinity) não ganha 'Mais recomendada' nem envenena a ordem", () => {
    const highlights = buildBusinessHighlights([
      business("nan", { neighborRecs: Number.NaN }),
      business("inf", { neighborRecs: Number.POSITIVE_INFINITY }),
      business("real", { neighborRecs: 2 }),
    ]);
    expect(highlights.map((h) => h.business.id)).toEqual(["real"]);
  });

  it("destaque já usado não bloqueia o próximo candidato provado da categoria seguinte", () => {
    const highlights = buildBusinessHighlights([
      business("top", { neighborRecs: 10, is_verified: true, createdAt: "2026-12-10T00:00:00Z" }),
      business("ver2", { is_verified: true }),
      business("nova2", { createdAt: "2026-12-05T00:00:00Z" }),
    ]);
    expect(highlights.map((h) => [h.label, h.business.id])).toEqual([
      ["Mais recomendada", "top"],
      ["Verificada", "ver2"],
      ["Nova no bairro", "nova2"],
    ]);
  });
});
