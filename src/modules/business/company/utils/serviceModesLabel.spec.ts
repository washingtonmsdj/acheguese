import { describe, expect, it } from "vitest";
import { formatProvenServiceModes } from "./serviceModesLabel";

describe("formatProvenServiceModes (onda337a empresas1)", () => {
  it("ausente não inventa presencial", () => {
    expect(formatProvenServiceModes(undefined)).toBe("Não informadas");
    expect(formatProvenServiceModes(null)).toBe("Não informadas");
  });

  it("vazio ou só espaços não inventa presencial", () => {
    expect(formatProvenServiceModes([])).toBe("Não informadas");
    expect(formatProvenServiceModes(["", "  "])).toBe("Não informadas");
  });

  it("modo provado usa o rótulo do SSOT", () => {
    expect(formatProvenServiceModes(["presencial"])).toBe(
      "Atendimento Presencial",
    );
    expect(formatProvenServiceModes(["delivery", "retirada"])).toBe(
      "Delivery, Retirada",
    );
  });

  it("legado (rótulo/caixa/espaços) canoniza pelo SSOT e deduplica", () => {
    expect(
      formatProvenServiceModes([
        "Atendimento Presencial",
        " presencial ",
        "DELIVERY",
      ]),
    ).toBe("Atendimento Presencial, Delivery");
  });

  it("desconhecido é descartado; sem provado, não informadas", () => {
    expect(formatProvenServiceModes(["teletransporte"])).toBe(
      "Não informadas",
    );
    expect(formatProvenServiceModes(["teletransporte", "online"])).toBe(
      "Atendimento Online",
    );
  });
});
