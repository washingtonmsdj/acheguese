import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));

vi.mock("@/integrations/supabase", () => ({ supabase: { rpc } }));
vi.mock("@/core/trust", () => ({
  OperationalTrustCommandService: { submitWorkOpportunityFeedback: vi.fn() },
}));

import { workOpportunityTrustService } from "./WorkOpportunityTrustService";

const PROFESSIONAL_ID = "00000000-0000-4000-8000-000000000010";
const valid = {
  professional_id: PROFESSIONAL_ID,
  total_feedback: 3,
  avg_rating: 4.33,
  positive_feedback: 2,
  neutral_feedback: 1,
  negative_feedback: 0,
};

describe("professional reputation snapshot cast audit", () => {
  beforeEach(() => rpc.mockReset());

  it("aceita snapshot provado e descarta chave desconhecida", async () => {
    rpc.mockResolvedValue({ data: { ...valid, injected: true }, error: null });
    await expect(
      workOpportunityTrustService.getProfessionalReputation(PROFESSIONAL_ID),
    ).resolves.toEqual(valid);
  });

  it.each([
    ["avg texto", { avg_rating: "4.33" }],
    ["avg fora da faixa", { avg_rating: 9 }],
    ["contagem negativa", { total_feedback: -1 }],
    ["contagem fracionaria", { positive_feedback: 1.5 }],
    ["outro profissional", { professional_id: "00000000-0000-4000-8000-000000000099" }],
    ["campo ausente", { neutral_feedback: undefined }],
  ])("recusa snapshot corrompido: %s", async (_label, corrupt) => {
    rpc.mockResolvedValue({ data: { ...valid, ...corrupt }, error: null });
    await expect(
      workOpportunityTrustService.getProfessionalReputation(PROFESSIONAL_ID),
    ).rejects.toThrow("Reputacao profissional indisponivel.");
  });
});
