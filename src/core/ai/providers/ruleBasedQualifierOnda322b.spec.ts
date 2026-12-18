import { describe, expect, it } from "vitest";
import { RuleBasedAIProvider } from "./RuleBasedAIProvider";

/**
 * Onda 322B — o fallback local descartava o qualificador da consulta:
 * `normalizedQuery` era só o termo que casou ("pizzaria vegana" → "pizzaria"),
 * então os handlers devolviam resultado sem o qualificador como se ele
 * tivesse sido aplicado (sucesso falso de filtro). O Edge já emite a
 * consulta qualificada ("pizzaria barata"); o fallback tem de fazer o mesmo,
 * sem arrastar as expressões de filtro (delivery/aberto agora/urgente/raio/
 * "perto de mim") para o texto buscado — elas viram filtro, não termo AND.
 */
describe("RuleBasedAIProvider — qualificador preservado (onda 322B)", () => {
  const provider = new RuleBasedAIProvider();

  it("empresa: mantém o qualificador no normalizedQuery", async () => {
    const intent = await provider.parseIntent({ query: "pizzaria vegana" });
    expect(intent.type).toBe("business_search");
    expect(intent.normalizedQuery).toBe("pizzaria vegana");
    expect(intent.filters.category).toBe("restaurante");
  });

  it("serviço: mantém o qualificador e dobra acento", async () => {
    const intent = await provider.parseIntent({ query: "eletricista residencial" });
    expect(intent.type).toBe("service_search");
    expect(intent.normalizedQuery).toBe("eletricista residencial");

    const accented = await provider.parseIntent({ query: "técnico de celular" });
    expect(accented.type).toBe("service_search");
    expect(accented.normalizedQuery).toBe("tecnico celular");
  });

  it("expressões de filtro não viram termo de texto", async () => {
    const delivery = await provider.parseIntent({ query: "pizzaria vegana com delivery" });
    expect(delivery.normalizedQuery).toBe("pizzaria vegana");
    expect(delivery.filters.delivery).toBe(true);

    const openNow = await provider.parseIntent({ query: "farmácia popular aberta agora" });
    expect(openNow.normalizedQuery).toBe("farmacia popular");
    expect(openNow.filters.tags).toContain("aberto_agora");

    const urgent = await provider.parseIntent({ query: "encanador urgente" });
    expect(urgent.normalizedQuery).toBe("encanador");
    expect(urgent.filters.urgent).toBe(true);
  });

  it("raio e 'perto de mim' não poluem o texto buscado", async () => {
    const radius = await provider.parseIntent({ query: "mercado orgânico a 2 km" });
    expect(radius.normalizedQuery).toBe("mercado organico");

    const nearby = await provider.parseIntent({ query: "eletricista perto de mim" });
    expect(nearby.normalizedQuery).toBe("eletricista");
  });

  it("pedido coloquial não vira termo AND", async () => {
    const intent = await provider.parseIntent({ query: "quero uma pizzaria vegana" });
    expect(intent.normalizedQuery).toBe("pizzaria vegana");

    const territory = await provider.parseIntent({ query: "empresa no meu bairro" });
    expect(territory.type).toBe("business_search");
    expect(territory.normalizedQuery).toBe("empresa");
  });

  it("sem qualificador, idêntico à base; unknown intacto", async () => {
    const plain = await provider.parseIntent({ query: "pizzaria" });
    expect(plain.normalizedQuery).toBe("pizzaria");

    const unknown = await provider.parseIntent({ query: "me conte uma piada" });
    expect(unknown.type).toBe("unknown");
  });
});
