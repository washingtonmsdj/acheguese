import { describe, expect, it } from "vitest";

import { AIIntentSchema } from "../domain/types";
import { IntentParser } from "../intent/IntentParser";
import type { AIProvider } from "../domain/types";

/**
 * Onda 312B — saída do provider de IA (Edge) com `null`/branco/tag
 * não-canônica não pode derrubar a intenção inteira para o fallback
 * local (que desconhece termos como "oficina"/"dentista" e recusa a
 * busca como `unknown`), nem virar filtro falso (`eq("   ")`).
 * Tipo desconhecido e raio fora da faixa seguem rejeitando
 * (fail-closed para o fallback determinístico).
 */

function providerReturning(payload: unknown): AIProvider {
  return { parseIntent: async () => payload };
}

describe("AIIntentSchema — saneamento da saída do provider (onda 312B)", () => {
  it("null em filtros opcionais vira ausência, sem perder a classificação", async () => {
    const parser = new IntentParser(
      providerReturning({
        type: "business_search",
        query: "oficina perto de mim",
        normalizedQuery: "oficina",
        confidence: 0.9,
        filters: {
          category: null,
          tags: null,
          radiusKm: null,
          delivery: null,
          urgent: null,
          priceHint: null,
        },
        source: "ai",
      }),
    );

    const intent = await parser.parse({ query: "oficina perto de mim" });

    expect(intent.type).toBe("business_search");
    expect(intent.source).toBe("ai");
    expect(intent.filters).toEqual({ tags: [] });
  });

  it("filters null/ausente vira { tags: [] }", () => {
    const base = {
      type: "service_search",
      query: "dentista",
      normalizedQuery: "dentista",
      confidence: 0.8,
      source: "ai",
    };

    expect(AIIntentSchema.parse({ ...base, filters: null }).filters).toEqual({
      tags: [],
    });
    expect(AIIntentSchema.parse(base).filters).toEqual({ tags: [] });
  });

  it("categoria só com espaços não vira filtro eq('   '); categoria real é aparada", () => {
    const base = {
      type: "business_search",
      query: "pizza",
      normalizedQuery: "pizza",
      confidence: 0.8,
      source: "ai",
    };

    expect(
      AIIntentSchema.parse({ ...base, filters: { category: "   ", tags: [] } })
        .filters.category,
    ).toBeUndefined();
    expect(
      AIIntentSchema.parse({
        ...base,
        filters: { category: "  restaurante ", tags: [] },
      }).filters.category,
    ).toBe("restaurante");
  });

  it("tags são canonicalizadas para o formato que os handlers comparam", () => {
    const intent = AIIntentSchema.parse({
      type: "business_search",
      query: "farmácia aberta agora com delivery",
      normalizedQuery: "farmacia",
      confidence: 0.8,
      filters: {
        tags: ["Aberto Agora", " Delivery ", "aberto-agora", "", "  "],
      },
      source: "ai",
    });

    // SearchBusinessesActionHandler compara "aberto_agora"/"delivery" exatos.
    expect(intent.filters.tags).toEqual(["aberto_agora", "delivery"]);
  });

  it("normalizedQuery/query são aparados; normalizedQuery em branco rejeita", () => {
    const intent = AIIntentSchema.parse({
      type: "business_search",
      query: "  pizza  ",
      normalizedQuery: "  pizza ",
      confidence: 0.8,
      filters: { tags: [] },
      source: "ai",
    });
    expect(intent.query).toBe("pizza");
    expect(intent.normalizedQuery).toBe("pizza");

    expect(() =>
      AIIntentSchema.parse({
        type: "business_search",
        query: "pizza",
        normalizedQuery: "   ",
        confidence: 0.8,
        filters: { tags: [] },
        source: "ai",
      }),
    ).toThrow();
  });

  it("confiança fora de [0,1] é limitada, não derruba a intenção", () => {
    const base = {
      type: "business_search",
      query: "pizza",
      normalizedQuery: "pizza",
      filters: { tags: [] },
      source: "ai",
    };

    expect(AIIntentSchema.parse({ ...base, confidence: 91 }).confidence).toBe(1);
    expect(AIIntentSchema.parse({ ...base, confidence: -0.5 }).confidence).toBe(0);
    expect(AIIntentSchema.parse({ ...base, confidence: 0.42 }).confidence).toBe(0.42);
  });

  it("fail-closed preservado: tipo desconhecido e raio fora da faixa rejeitam", () => {
    const base = {
      query: "pizza",
      normalizedQuery: "pizza",
      confidence: 0.8,
      source: "ai",
    };

    expect(() =>
      AIIntentSchema.parse({ ...base, type: "chat", filters: { tags: [] } }),
    ).toThrow();
    expect(() =>
      AIIntentSchema.parse({
        ...base,
        type: "business_search",
        filters: { tags: [], radiusKm: 100 },
      }),
    ).toThrow();
    expect(() =>
      AIIntentSchema.parse({
        ...base,
        type: "business_search",
        filters: { tags: [], delivery: "sim" },
      }),
    ).toThrow();
  });
});
