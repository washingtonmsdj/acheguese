import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 288B (Busca) — irmaos catch->vazio registrados na 287B:
// listPublicCommunitiesForDiscovery e listPublicOpportunities (sem
// consumidor de UI hoje: so definicao/wrapper, provado por grep) e os
// pares diretos de leitura publica nos mesmos dois servicos engoliam
// erro -> []/null, afirmando "nenhum resultado/nao encontrado" em falha
// real. Agora relancam; quem chama decide (failedBuckets 283B ou
// erro+retry). Nao duplica os buckets 279/283B/286B/287B
// (searchPublicCommunities/searchPublicPosts/listPublicOpportunityCards
// ficam com os patches daquelas ondas). Vazio real continua []/null.

const db = vi.hoisted(() => {
  const state: {
    result: {
      data: unknown;
      error: { message: string; code?: string } | null;
    };
  } = { result: { data: [], error: null } };
  const builder: Record<string, unknown> = {};
  for (const method of [
    "select",
    "eq",
    "neq",
    "in",
    "ilike",
    "or",
    "order",
    "limit",
    "range",
    "update",
  ]) {
    builder[method] = () => builder;
  }
  builder.maybeSingle = () => Promise.resolve(state.result);
  builder.single = () => Promise.resolve(state.result);
  builder.then = (resolve: (value: typeof state.result) => void) =>
    resolve(state.result);
  return { state, from: vi.fn(() => builder) };
});

vi.mock("@/integrations/supabase", () => ({ supabase: { from: db.from } }));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));
vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: { getCurrentUser: vi.fn(async () => ({ id: "user-1" })) },
}));
vi.mock("@/core/posts/services", () => ({ postService: {} }));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getProfilesByUserId: vi.fn(async () => [{ id: "profile-1" }]),
  },
}));
vi.mock("@/core/professional/services/ProfessionalUrlService", () => ({
  ProfessionalUrlService: {},
}));

import { CommunityExperienceRepository } from "@/core/community-experience/repositories/CommunityExperienceRepository";
import { CommunityExperienceService } from "@/core/community-experience/services/CommunityExperienceService";
import { workOpportunitiesService } from "@/core/work-opportunities/services/WorkOpportunitiesService";

const read = (path: string) => readFileSync(path, "utf8");
const fail = (message: string) => {
  db.state.result = { data: null, error: { message, code: "XX000" } };
};

beforeEach(() => {
  db.from.mockClear();
  db.state.result = { data: [], error: null };
});

describe("irmaos de descoberta da busca: erro != vazio (onda 288B)", () => {
  it("listPublicCommunitiesForDiscovery: erro rejeita, nunca resolve []", async () => {
    fail("discovery unavailable");
    await expect(
      CommunityExperienceRepository.listPublicCommunitiesForDiscovery(),
    ).rejects.toMatchObject({ message: "discovery unavailable" });
    // wrapper do service propaga (nao engole)
    await expect(
      CommunityExperienceService.listPublicCommunitiesForDiscovery({
        scope: "location",
        location_id: "city-1",
      }),
    ).rejects.toMatchObject({ message: "discovery unavailable" });
  });

  it("listPublicCommunitiesForDiscovery: escopo none e vazio legitimo, sem query", async () => {
    await expect(
      CommunityExperienceService.listPublicCommunitiesForDiscovery({
        scope: "none",
      }),
    ).resolves.toEqual([]);
    expect(db.from).not.toHaveBeenCalled();
  });

  it("find* de comunidade: erro rejeita, nao-encontrado continua null", async () => {
    fail("community lookup unavailable");
    await expect(
      CommunityExperienceRepository.findCommunityById("c-1"),
    ).rejects.toMatchObject({ message: "community lookup unavailable" });
    await expect(
      CommunityExperienceRepository.findCommunityByCityAndSlug("city-1", "pituba"),
    ).rejects.toMatchObject({ message: "community lookup unavailable" });
    await expect(
      CommunityExperienceRepository.findCommunityProfileByTerritory(
        "city",
        "city-1",
      ),
    ).rejects.toMatchObject({ message: "community lookup unavailable" });

    db.state.result = { data: null, error: null };
    await expect(
      CommunityExperienceRepository.findCommunityById("c-404"),
    ).resolves.toBeNull();
    await expect(
      CommunityExperienceRepository.findCommunityProfileByTerritory(
        "city",
        "city-404",
      ),
    ).resolves.toBeNull();
  });

  it("listPublicOpportunities: erro rejeita, nunca resolve []", async () => {
    fail("opportunities unavailable");
    await expect(
      workOpportunitiesService.listPublicOpportunities(),
    ).rejects.toThrow("opportunities unavailable");
  });

  it("pares diretos de oportunidades: erro rejeita, nunca []/null falso", async () => {
    fail("detail unavailable");
    await expect(
      workOpportunitiesService.getPublicOpportunityDetail("opp-1"),
    ).rejects.toThrow("detail unavailable");
    await expect(
      workOpportunitiesService.listRecentOpportunitiesByAuthorProfile("p-1"),
    ).rejects.toThrow("detail unavailable");
    await expect(
      workOpportunitiesService.getOpportunityByPostId("post-1"),
    ).rejects.toThrow("detail unavailable");
    await expect(
      workOpportunitiesService.listMyProfessionalProfiles(),
    ).rejects.toThrow("detail unavailable");
  });

  it("vazio real continua []/null nos irmaos (sem erro, sem resultado)", async () => {
    await expect(
      CommunityExperienceRepository.listPublicCommunitiesForDiscovery(),
    ).resolves.toEqual([]);
    await expect(
      workOpportunitiesService.listPublicOpportunities(),
    ).resolves.toEqual([]);
    await expect(
      workOpportunitiesService.listRecentOpportunitiesByAuthorProfile("p-1"),
    ).resolves.toEqual([]);
    await expect(
      workOpportunitiesService.listMyProfessionalProfiles(),
    ).resolves.toEqual([]);

    db.state.result = { data: null, error: null };
    await expect(
      workOpportunitiesService.getPublicOpportunityDetail("opp-404"),
    ).resolves.toBeNull();
    await expect(
      workOpportunitiesService.getOpportunityByPostId("post-404"),
    ).resolves.toBeNull();
  });

  it("pagina de detalhe distingue erro de nao-encontrado, com retry e stale", () => {
    const page = read(
      "src/modules/work-opportunities/pages/WorkOpportunityDetailPage.tsx",
    );
    expect(page).toContain("isError");
    expect(page).toContain("Não foi possível carregar a oportunidade");
    expect(page).toContain("Tentar novamente");
    // nao-encontrado real continua existindo
    expect(page).toContain("Oportunidade não encontrada");
    // erro com detalhe anterior nao apaga a pagina (aviso stale)
    expect(page).toContain("último");
    expect(page).toContain("detalhe carregado");
  });
});
