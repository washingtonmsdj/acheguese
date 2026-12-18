import { beforeEach, describe, expect, it, vi } from "vitest";

const supabaseMocks = vi.hoisted(() => ({
  mockRpc: vi.fn(),
  mockFrom: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: supabaseMocks.mockFrom,
    rpc: supabaseMocks.mockRpc,
  },
}));

import {
  AdCampaignRequestService,
  type AdCampaignRequestInput,
} from "../AdCampaignRequestService";

const baseInput: AdCampaignRequestInput = {
  ownerBusinessId: "business-1",
  advertiserName: "Padaria Central",
  title: "Pao frances em destaque",
  description: "Fresquinho todos os dias para o bairro.",
  placementKey: "sidebar_widget",
  startsAt: "2026-07-09",
  territoryRefId: "location-1",
  territoryType: "district",
};

function localMidnightIso(year: number, monthIndex: number, day: number): string {
  return new Date(year, monthIndex, day).toISOString();
}

describe("AdCampaignRequestService janela de datas (onda 294A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    supabaseMocks.mockRpc.mockResolvedValue({ data: "campaign-1", error: null });
  });

  it("data só-dia de início é meia-noite local, não UTC (não começa na véspera)", async () => {
    await AdCampaignRequestService.requestBusinessCampaign({ ...baseInput });
    expect(supabaseMocks.mockRpc.mock.calls[0][1].payload.starts_at).toBe(
      localMidnightIso(2026, 6, 9),
    );
  });

  it("campanha de um dia (início = fim) é aceita e cobre o dia inteiro local", async () => {
    await AdCampaignRequestService.requestBusinessCampaign({
      ...baseInput,
      endsAt: "2026-07-09",
    });
    const payload = supabaseMocks.mockRpc.mock.calls[0][1].payload;
    expect(payload.starts_at).toBe(localMidnightIso(2026, 6, 9));
    // Entrega é starts_at <= agora < ends_at: fim inclusivo = meia-noite
    // local do dia seguinte, senão o RPC rejeita ends_at <= starts_at.
    expect(payload.ends_at).toBe(localMidnightIso(2026, 6, 10));
  });

  it("rejeita data inexistente no calendário em vez de rolar para outro dia", async () => {
    await expect(
      AdCampaignRequestService.requestBusinessCampaign({
        ...baseInput,
        startsAt: "2026-02-31",
      }),
    ).rejects.toThrow("Data inicial invalido.");
    await expect(
      AdCampaignRequestService.requestBusinessCampaign({
        ...baseInput,
        endsAt: "2026-02-31",
      }),
    ).rejects.toThrow("Data final invalido.");
    expect(supabaseMocks.mockRpc).not.toHaveBeenCalled();
  });

  it("rejeita fim antes do início com erro claro, sem chamar o RPC", async () => {
    await expect(
      AdCampaignRequestService.requestBusinessCampaign({
        ...baseInput,
        endsAt: "2026-07-08",
      }),
    ).rejects.toThrow("Data final deve ser posterior a data inicial.");
    expect(supabaseMocks.mockRpc).not.toHaveBeenCalled();
  });

  it("instante ISO completo mantém a semântica de instante", async () => {
    await AdCampaignRequestService.requestBusinessCampaign({
      ...baseInput,
      startsAt: "2026-07-09T15:30:00.000Z",
      endsAt: "2026-07-10T15:30:00.000Z",
    });
    const payload = supabaseMocks.mockRpc.mock.calls[0][1].payload;
    expect(payload.starts_at).toBe("2026-07-09T15:30:00.000Z");
    expect(payload.ends_at).toBe("2026-07-10T15:30:00.000Z");
  });
});
