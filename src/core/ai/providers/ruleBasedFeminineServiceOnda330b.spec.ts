import { describe, expect, it } from "vitest";
import { RuleBasedAIProvider } from "./RuleBasedAIProvider";

const provider = new RuleBasedAIProvider();

describe("RuleBasedAIProvider — profissão no feminino (onda 330B)", () => {
  it.each([
    ["preciso de uma advogada", "advogado"],
    ["arquiteta no bairro", "arquiteto"],
    ["chaveira urgente", "chaveiro"],
    ["encanadora perto de mim", "encanador"],
    ["jardineira para o quintal", "jardineiro quintal"],
    ["marceneira sob medida", "marceneiro sob medida"],
    ["pintora de parede", "pintor parede"],
  ])("'%s' vira service_search canônico '%s'", async (query, canonical) => {
    const intent = await provider.parseIntent({ query });
    expect(intent.type).toBe("service_search");
    expect(intent.normalizedQuery).toBe(canonical);
    expect(intent.filters.category).toBe(canonical.split(" ")[0]);
  });

  it("plural feminino também casa ('advogadas')", async () => {
    const intent = await provider.parseIntent({ query: "advogadas na pituba" });
    expect(intent.type).toBe("service_search");
    expect(intent.normalizedQuery).toBe("advogado pituba");
  });

  it("masculino e invariante seguem idênticos", async () => {
    const masc = await provider.parseIntent({ query: "preciso de um advogado" });
    expect(masc.type).toBe("service_search");
    expect(masc.normalizedQuery).toBe("advogado");
    const inv = await provider.parseIntent({ query: "eletricista no bairro" });
    expect(inv.type).toBe("service_search");
    expect(inv.normalizedQuery).toBe("eletricista");
  });

  it("termo ambíguo não inventa serviço ('oficina mecânica')", async () => {
    const intent = await provider.parseIntent({ query: "oficina mecânica" });
    expect(intent.type).toBe("unknown");
  });
});
