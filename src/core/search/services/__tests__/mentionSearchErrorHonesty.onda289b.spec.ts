import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 289B (Busca) — autocomplete de mencoes: searchBusinessesByName
// engolia erro -> [] e CommunityQAService.searchMentions idem, afirmando
// "nenhuma mencao" em falha real (profissionais ja relanca desde a 286B,
// entao falha parcial tambem virava vazio falso). Agora ambos relancam,
// o hook captura com o gate anti-obsoleto e expoe mentionSearchError, e
// o AnswerForm mostra erro+retry distinto de vazio. Termo curto/invalido
// e vazio real continuam [].

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  searchProfessionals: vi.fn(),
  searchBusinessesByName: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.from, rpc: vi.fn() },
}));
vi.mock("@/core/location", () => ({
  LocationHierarchyReadService: { getDescendantIds: vi.fn() },
}));
vi.mock("@/core/location/utils", () => ({ applyTerritoryFilter: vi.fn() }));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getProfilesByIds: vi.fn() },
}));
vi.mock("@/core/contact", () => ({ EntityContactService: {} }));
vi.mock("@/core/professional/services/ProfessionalService", () => ({
  ProfessionalService: { searchProfessionals: mocks.searchProfessionals },
}));
vi.mock("@/core/business/services/BusinessService", () => ({
  BusinessService: { searchBusinessesByName: mocks.searchBusinessesByName },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));

import { searchBusinessesByName } from "@/core/business/services/business.queries";
import { CommunityQAService } from "@/core/community-recommendations/services/CommunityQAService";

function query(result: { data: unknown; error: unknown }) {
  const builder: Record<string, unknown> = {};
  for (const m of ["select", "eq", "ilike", "limit"]) {
    builder[m] = () => builder;
  }
  builder.then = (resolve: (v: typeof result) => void) => resolve(result);
  return builder;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.searchProfessionals.mockResolvedValue([]);
  mocks.searchBusinessesByName.mockResolvedValue([]);
});

describe("busca de mencoes: erro != vazio (onda 289B)", () => {
  it("searchBusinessesByName: erro do banco rejeita, nunca resolve []", async () => {
    mocks.from.mockReturnValue(
      query({ data: null, error: { message: "db down", code: "XX000" } }),
    );
    await expect(searchBusinessesByName("pizza")).rejects.toMatchObject({
      message: "db down",
    });
  });

  it("searchBusinessesByName: vazio real e termo curto continuam []", async () => {
    mocks.from.mockReturnValue(query({ data: [], error: null }));
    await expect(searchBusinessesByName("pizza")).resolves.toEqual([]);
    await expect(searchBusinessesByName("p")).resolves.toEqual([]);
  });

  // Contrato da main (onda 21) supersede o throw da 289B: falha de uma
  // fonte = parcial sinalizado; das duas = rejeita. Nunca vazio falso.
  it("searchMentions: falha de empresas vira parcial sinalizado", async () => {
    mocks.searchBusinessesByName.mockRejectedValue(
      new Error("businesses unavailable"),
    );
    await expect(CommunityQAService.searchMentions("pizza")).resolves.toEqual({
      results: [],
      partialError: true,
    });
  });

  it("searchMentions: falha das duas fontes rejeita", async () => {
    mocks.searchProfessionals.mockRejectedValue(
      new Error("professionals unavailable"),
    );
    mocks.searchBusinessesByName.mockRejectedValue(
      new Error("businesses unavailable"),
    );
    await expect(CommunityQAService.searchMentions("pizza")).rejects.toThrow();
  });

  it("searchMentions: vazio real dos dois lados continua vazio sem erro", async () => {
    await expect(CommunityQAService.searchMentions("pizza")).resolves.toEqual({
      results: [],
      partialError: false,
    });
    await expect(CommunityQAService.searchMentions("p")).resolves.toEqual({
      results: [],
      partialError: false,
    });
  });

  it("hook captura com gate e UI mostra erro distinto de vazio", () => {
    const hook = readFileSync(
      "src/core/community-recommendations/hooks/useRecomendacaoDetail.ts",
      "utf8",
    );
    expect(hook).toContain("mentionError");
    expect(hook).toContain('setMentionError("erro")');
    const form = readFileSync(
      "src/shared/components/recomendacoes/AnswerForm.tsx",
      "utf8",
    );
    expect(form).toContain('role="alert"');
    expect(form).toContain("Não foi possível buscar indicações agora");
    const page = readFileSync(
      "src/core/community-recommendations/pages/RecomendacaoDetailPage.tsx",
      "utf8",
    );
    expect(page).toContain("mentionError={mentionError}");
  });
});
