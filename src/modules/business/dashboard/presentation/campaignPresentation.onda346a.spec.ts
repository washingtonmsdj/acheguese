import { describe, expect, it } from "vitest";
import {
  formatCampaignDate,
  getCampaignBillingLabel,
  getCampaignPlacementLabel,
  getCampaignReviewLabel,
} from "./campaignPresentation";

describe("campaignPresentation — fora do contrato não vira vazio nem quebra (onda 346A)", () => {
  it("valores conhecidos mantêm os rótulos atuais", () => {
    expect(getCampaignReviewLabel("approved")).toBe("Aprovado");
    expect(getCampaignBillingLabel("paid")).toBe("Pago");
    expect(getCampaignPlacementLabel("sidebar_widget")).toBe(
      "Anuncios locais da Home",
    );
  });

  it("revisão/pagamento/posição desconhecidos exibem o valor cru, nunca badge vazio", () => {
    expect(getCampaignReviewLabel("under_review_v2")).toBe("under_review_v2");
    expect(getCampaignBillingLabel("chargeback")).toBe("chargeback");
    expect(getCampaignPlacementLabel("stories")).toBe("stories");
  });

  it("valor ausente ou em branco é declarado, não inventado", () => {
    expect(getCampaignReviewLabel(null)).toBe("Não informado");
    expect(getCampaignBillingLabel(undefined)).toBe("Não informado");
    expect(getCampaignPlacementLabel("  ")).toBe("Não informado");
  });

  it("data inválida não lança RangeError nem afirma uma data", () => {
    expect(() => formatCampaignDate("nao-e-data")).not.toThrow();
    expect(formatCampaignDate("nao-e-data")).toBe("Data não reconhecida");
    expect(formatCampaignDate("2026-13-40T00:00:00.000Z")).toBe(
      "Data não reconhecida",
    );
  });

  it("data válida e ausência seguem como antes", () => {
    expect(formatCampaignDate("2026-07-09T12:00:00.000Z")).toMatch(
      /^\d{2}\/\d{2}\/2026$/,
    );
    expect(formatCampaignDate(null)).toBe("Sem data final");
  });
});
