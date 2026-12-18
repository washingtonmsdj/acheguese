import { describe, expect, it } from "vitest";
import { RuleBasedAIProvider } from "./RuleBasedAIProvider";

const provider = new RuleBasedAIProvider();

describe("RuleBasedAIProvider — negação de filtro (onda 329B)", () => {
  it("'pizzaria sem delivery' não marca delivery", async () => {
    const intent = await provider.parseIntent({ query: "pizzaria sem delivery" });
    expect(intent.type).toBe("business_search");
    expect(intent.filters.tags).not.toContain("delivery");
    expect(intent.filters.delivery).toBe(false);
  });

  it("'farmácia que não faz entrega' não marca delivery", async () => {
    const intent = await provider.parseIntent({
      query: "farmácia que não faz entrega",
    });
    expect(intent.filters.tags).not.toContain("delivery");
    expect(intent.filters.delivery).toBe(false);
  });

  it("'pizzaria com delivery' segue marcando delivery", async () => {
    const intent = await provider.parseIntent({ query: "pizzaria com delivery" });
    expect(intent.filters.tags).toContain("delivery");
    expect(intent.filters.delivery).toBe(true);
  });

  it("menção positiva depois da negada volta a marcar delivery", async () => {
    const intent = await provider.parseIntent({
      query: "pizzaria sem delivery no balcão, mas com entrega rápida",
    });
    expect(intent.filters.tags).toContain("delivery");
    expect(intent.filters.delivery).toBe(true);
  });

  it("'farmácia, não precisa estar aberta agora' não marca aberto_agora", async () => {
    const intent = await provider.parseIntent({
      query: "farmácia, não precisa estar aberta agora",
    });
    expect(intent.filters.tags).not.toContain("aberto_agora");
  });

  it("'farmácia aberta agora' segue marcando aberto_agora", async () => {
    const intent = await provider.parseIntent({ query: "farmácia aberta agora" });
    expect(intent.filters.tags).toContain("aberto_agora");
  });

  it("negação distante não cancela pedido positivo", async () => {
    const intent = await provider.parseIntent({
      query: "pizzaria não muito cara, com delivery",
    });
    expect(intent.filters.tags).toContain("delivery");
    expect(intent.filters.delivery).toBe(true);
  });
});
