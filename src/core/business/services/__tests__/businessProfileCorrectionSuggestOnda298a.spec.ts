import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 298A empresas1: sugestao de correcao do perfil publico aceitava
// qualquer sourceUrl (javascript:/data:/credenciais/lixo) e valor vazio,
// gravando na fila com toast de sucesso. A fonte e exibida como link na
// fila de qualidade; lixo aceito em silencio e sucesso falso.

const rpcMock = vi.hoisted(() => vi.fn());

vi.mock("@/integrations/supabase", () => ({
  supabase: { rpc: rpcMock },
}));

import {
  BusinessProfileCorrectionService,
  type BusinessProfileCorrectionField,
} from "../BusinessProfileCorrectionService";

const record = {
  id: "correction-1",
  business_id: "business-1",
  field_code: "phone",
  proposed_value: "71999990000",
  source_url: null,
  explanation: null,
  status: "pending",
  created_at: "2026-12-18T00:00:00Z",
};

describe("BusinessProfileCorrectionService.suggest: validacao SSOT (onda 298A)", () => {
  beforeEach(() => {
    rpcMock.mockReset();
    rpcMock.mockResolvedValue({ data: record, error: null });
  });

  it.each([
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "//evil.example/fonte",
    "https://usuario:senha@exemplo.com/fonte",
    "nao-e-url",
    "/caminho/relativo",
  ])("rejeita fonte insegura/invalida sem chamar a RPC: %s", async (sourceUrl) => {
    await expect(
      BusinessProfileCorrectionService.suggest({
        businessId: "business-1",
        fieldCode: "phone",
        proposedValue: "71999990000",
        sourceUrl,
      }),
    ).rejects.toThrow("Informe uma URL de fonte válida");
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("rejeita valor proposto vazio e campo desconhecido sem chamar a RPC", async () => {
    await expect(
      BusinessProfileCorrectionService.suggest({
        businessId: "business-1",
        fieldCode: "phone",
        proposedValue: "   ",
      }),
    ).rejects.toThrow("Informe o dado correto");
    await expect(
      BusinessProfileCorrectionService.suggest({
        businessId: "business-1",
        fieldCode: "campo_inventado" as BusinessProfileCorrectionField,
        proposedValue: "valor",
      }),
    ).rejects.toThrow("Selecione um dado válido");
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("rejeita textos acima do limite da tela sem truncar em silencio", async () => {
    await expect(
      BusinessProfileCorrectionService.suggest({
        businessId: "business-1",
        fieldCode: "phone",
        proposedValue: "x".repeat(1201),
      }),
    ).rejects.toThrow("excede o limite");
    await expect(
      BusinessProfileCorrectionService.suggest({
        businessId: "business-1",
        fieldCode: "phone",
        proposedValue: "71999990000",
        explanation: "x".repeat(1001),
      }),
    ).rejects.toThrow("excede o limite");
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("fonte http/https valida e normalizada; vazia vira null", async () => {
    await BusinessProfileCorrectionService.suggest({
      businessId: "business-1",
      fieldCode: "phone",
      proposedValue: " 71999990000 ",
      sourceUrl: " https://exemplo.com/fonte ",
      explanation: "  conferido  ",
    });
    expect(rpcMock).toHaveBeenCalledWith("create_business_profile_correction", {
      p_business_id: "business-1",
      p_field_code: "phone",
      p_proposed_value: "71999990000",
      p_source_url: "https://exemplo.com/fonte",
      p_explanation: "conferido",
    });

    rpcMock.mockClear();
    await BusinessProfileCorrectionService.suggest({
      businessId: "business-1",
      fieldCode: "phone",
      proposedValue: "71999990000",
      sourceUrl: "   ",
    });
    expect(rpcMock).toHaveBeenCalledWith(
      "create_business_profile_correction",
      expect.objectContaining({ p_source_url: null, p_explanation: null }),
    );
  });
});
