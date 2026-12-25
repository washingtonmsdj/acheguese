import { describe, expect, it } from "vitest";
import { RuleBasedAIProvider } from "../providers/RuleBasedAIProvider";
import { AIIntentSchema } from "../domain/types";

// Onda 320B: o fallback local ignorava o raio explicito no texto
// ("farmacia a 2 km"); so o Edge emitia radiusKm. Sem ele, os handlers
// (301B/303B/315B) buscavam sem raio e devolviam resultado longe como
// se estivesse dentro do raio pedido.
describe("RuleBasedAIProvider radiusKm (onda 320B)", () => {
  const provider = new RuleBasedAIProvider();

  it("empresa: 'farmacia a 2 km' emite radiusKm 2", async () => {
    const intent = await provider.parseIntent({ query: "farmácia a 2 km" });
    expect(intent.type).toBe("business_search");
    expect(intent.filters.radiusKm).toBe(2);
    expect(() => AIIntentSchema.parse(intent)).not.toThrow();
  });

  it("servico: 'eletricista ate 2,5 km' emite radiusKm 2.5", async () => {
    const intent = await provider.parseIntent({ query: "eletricista até 2,5 km" });
    expect(intent.type).toBe("service_search");
    expect(intent.filters.radiusKm).toBe(2.5);
  });

  it("metros: 'pizzaria a 500 metros' emite radiusKm 0.5", async () => {
    const intent = await provider.parseIntent({ query: "pizzaria a 500 metros" });
    expect(intent.filters.radiusKm).toBe(0.5);
  });

  it("sem raio no texto: radiusKm ausente (identico a base)", async () => {
    const intent = await provider.parseIntent({ query: "pizzaria com delivery" });
    expect(intent.filters.radiusKm).toBeUndefined();
  });

  it("'km 32' (rodovia) nao vira raio", async () => {
    const intent = await provider.parseIntent({ query: "mercado km 32" });
    expect(intent.type).toBe("business_search");
    expect(intent.filters.radiusKm).toBeUndefined();
  });

  it("raio acima do teto do schema (50) nao derruba a intencao nem inventa teto", async () => {
    const intent = await provider.parseIntent({ query: "farmacia a 100 km" });
    expect(intent.type).toBe("business_search");
    expect(intent.filters.radiusKm).toBeUndefined();
    expect(() => AIIntentSchema.parse(intent)).not.toThrow();
  });
});
