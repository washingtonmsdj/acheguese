import { describe, expect, it } from "vitest";

import { getBusinessStatusPresentation } from "./businessStatusPresentation";

describe("apresentação de status — ausência declarada (onda 330A)", () => {
  it("'unknown' não vaza enum cru nem tom de sucesso", () => {
    const presentation = getBusinessStatusPresentation("unknown");
    expect(presentation.label).toBe("Situação não confirmada");
    expect(presentation.tone).not.toBe("success");
    expect(presentation.unavailablePublicMessage).toContain(
      "Não foi possível confirmar",
    );
  });

  it("valor fora do contrato na apresentação também é ausência declarada", () => {
    expect(getBusinessStatusPresentation("archived").label).toBe(
      "Situação não confirmada",
    );
    expect(getBusinessStatusPresentation("").label).toBe(
      "Situação não confirmada",
    );
    expect(getBusinessStatusPresentation("active").label).toBe("Ativa");
    expect(getBusinessStatusPresentation("deleted").label).toBe("Desativada");
  });
});
