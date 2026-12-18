import { describe, expect, it } from "vitest";
import { resolvePrimaryServiceModeLabel } from "./primaryServiceMode";

describe("resolvePrimaryServiceModeLabel (onda334a)", () => {
  it("id do catálogo vira rótulo canônico, nunca o id cru", () => {
    expect(resolvePrimaryServiceModeLabel(["consumo_local"])).toBe(
      "Consumo no Local",
    );
    expect(resolvePrimaryServiceModeLabel(["domicilio"])).toBe(
      "Atendimento a Domicílio",
    );
  });

  it("rótulo gravado resolve para o mesmo rótulo canônico", () => {
    expect(resolvePrimaryServiceModeLabel(["Atendimento Online"])).toBe(
      "Atendimento Online",
    );
    expect(resolvePrimaryServiceModeLabel([" delivery "])).toBe("Delivery");
  });

  it("desconhecido/vazio não esconde modo provado seguinte", () => {
    expect(resolvePrimaryServiceModeLabel(["voo", "delivery"])).toBe(
      "Delivery",
    );
    expect(resolvePrimaryServiceModeLabel(["", "  ", "retirada"])).toBe(
      "Retirada",
    );
  });

  it("sem modo provado é ausência (null), nunca presencial inventado", () => {
    expect(resolvePrimaryServiceModeLabel(undefined)).toBeNull();
    expect(resolvePrimaryServiceModeLabel([])).toBeNull();
    expect(resolvePrimaryServiceModeLabel(["voo", ""])).toBeNull();
  });

  it("primeiro modo provado vence, ordem da empresa preservada", () => {
    expect(resolvePrimaryServiceModeLabel(["online", "presencial"])).toBe(
      "Atendimento Online",
    );
  });
});
