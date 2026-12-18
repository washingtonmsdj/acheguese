import { describe, expect, it } from "vitest";
import { RuleBasedAIProvider } from "../providers/RuleBasedAIProvider";

const provider = new RuleBasedAIProvider();
const parse = (query: string) => provider.parseIntent({ query });

describe("RuleBasedAIProvider — casamento por palavra inteira (onda 307B)", () => {
  it("não recusa busca legítima: 'quem entrega pizza' não casa a frase 'quem e'", async () => {
    const intent = await parse("quem entrega pizza");
    expect(intent.type).toBe("business_search");
    expect(intent.filters.category).toBe("restaurante");
    expect(intent.filters.delivery).toBe(true);
  });

  it("não inventa categoria: 'pet' dentro de 'competição'/'petisco' não é servicos", async () => {
    for (const query of ["competição", "petisco"]) {
      const intent = await parse(query);
      expect(intent.type).toBe("unknown");
      expect(intent.filters.category).toBeUndefined();
    }
  });

  it("não casa termo de negócio/serviço como substring de outra palavra", async () => {
    for (const query of ["alojamento", "empresarial", "profissionalismo"]) {
      const intent = await parse(query);
      expect(intent.type).toBe("unknown");
      expect(intent.filters.category).toBeUndefined();
    }
  });

  it("'aberto agora' marca aberto_agora, não urgente", async () => {
    const intent = await parse("pizzaria aberta agora");
    expect(intent.type).toBe("business_search");
    expect(intent.filters.tags).toContain("aberto_agora");
    expect(intent.filters.tags).not.toContain("urgente");
    expect(intent.filters.urgent).toBe(false);
  });

  it("tag não casa como substring: 'entregador' não é delivery", async () => {
    const intent = await parse("entregador");
    expect(intent.filters.tags).not.toContain("delivery");
  });

  it("preserva classificações legítimas", async () => {
    const pizza = await parse("pizzaria barata com delivery");
    expect(pizza.type).toBe("business_search");
    expect(pizza.filters.category).toBe("restaurante");
    expect(pizza.filters.delivery).toBe(true);

    const plumber = await parse("encanador urgente");
    expect(plumber.type).toBe("service_search");
    expect(plumber.filters.category).toBe("encanador");
    expect(plumber.filters.urgent).toBe(true);

    const joke = await parse("me conte uma piada");
    expect(joke.type).toBe("unknown");

    const who = await parse("quem é o dono da pizzaria");
    expect(who.type).toBe("unknown");
  });

  it("preserva 'agora' como urgência fora de 'aberto agora'", async () => {
    const intent = await parse("encanador agora");
    expect(intent.type).toBe("service_search");
    expect(intent.filters.urgent).toBe(true);

    const explicit = await parse("pizzaria aberta agora urgente");
    expect(explicit.filters.tags).toContain("aberto_agora");
    expect(explicit.filters.urgent).toBe(true);
  });

  it("aceita plural simples (s/es) e devolve o termo canônico", async () => {
    const pets = await parse("pets");
    expect(pets.type).toBe("business_search");
    expect(pets.filters.category).toBe("servicos");
    expect(pets.normalizedQuery).toBe("pet");

    const pharmacies = await parse("farmácias");
    expect(pharmacies.filters.category).toBe("farmacia");

    const plumbers = await parse("encanadores urgentes");
    expect(plumbers.type).toBe("service_search");
    expect(plumbers.normalizedQuery).toBe("encanador");
    expect(plumbers.filters.urgent).toBe(true);

    const painters = await parse("pintores");
    expect(painters.type).toBe("service_search");
    expect(painters.normalizedQuery).toBe("pintor");
  });
});
