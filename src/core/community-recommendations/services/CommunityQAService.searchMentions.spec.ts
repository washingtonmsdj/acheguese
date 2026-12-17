/**
 * Onda 21 — erro visível nas menções: falha de uma fonte não apaga a
 * outra nem vira "nenhuma menção" silencioso (antes: Promise.all +
 * catch -> [], outage de empresas sumia com os profissionais também).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  searchProfessionals: vi.fn(),
  searchBusinessesByName: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({ supabase: {} }));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {},
}));
vi.mock("@/core/professional/services/ProfessionalService", () => ({
  ProfessionalService: { searchProfessionals: mocks.searchProfessionals },
}));
vi.mock("@/core/business/services/BusinessService", () => ({
  BusinessService: { searchBusinessesByName: mocks.searchBusinessesByName },
}));

import { CommunityQAService } from "./CommunityQAService";

describe("CommunityQAService.searchMentions — erro != vazio (onda 21)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("termo curto: vazio genuíno sem consultar fontes", async () => {
    await expect(CommunityQAService.searchMentions("p")).resolves.toEqual({
      results: [],
      partialError: false,
    });
    expect(mocks.searchProfessionals).not.toHaveBeenCalled();
  });

  it("empresas fora do ar: mantém profissionais e sinaliza parcial", async () => {
    mocks.searchProfessionals.mockResolvedValue([
      { id: "p1", name: "Ana", category: "beleza", service: "corte" },
    ]);
    mocks.searchBusinessesByName.mockRejectedValue(new Error("postgrest down"));
    const out = await CommunityQAService.searchMentions("ana");
    expect(out.partialError).toBe(true);
    expect(out.results.map((r) => r.id)).toEqual(["p1"]);
  });

  it("as duas fontes falham: rejeita em vez de [] silencioso", async () => {
    mocks.searchProfessionals.mockRejectedValue(new Error("prof down"));
    mocks.searchBusinessesByName.mockRejectedValue(new Error("biz down"));
    await expect(CommunityQAService.searchMentions("ana")).rejects.toThrow(
      "prof down",
    );
  });

  it("sucesso: junta as duas fontes sem sinal de erro", async () => {
    mocks.searchProfessionals.mockResolvedValue([{ id: "p1", name: "Ana" }]);
    mocks.searchBusinessesByName.mockResolvedValue([
      { id: "b1", name: "Açaí da Lu", slug: "acai-da-lu" },
    ]);
    const out = await CommunityQAService.searchMentions("ana");
    expect(out.partialError).toBe(false);
    expect(out.results.map((r) => r.id)).toEqual(["p1", "b1"]);
  });
});
