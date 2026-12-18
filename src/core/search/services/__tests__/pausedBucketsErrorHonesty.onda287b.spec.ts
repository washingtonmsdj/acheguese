import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 287B (Busca) — buckets pausados honestos (bloqueio da 286B):
// comunidades/posts/oportunidades engoliam erro -> [] na fonte, entao o
// provider federado nunca rejeitava e o failedBuckets (contrato 283B)
// nunca sinalizava: a busca afirmava "nenhum resultado" em falha real.
// Classificados ja relanca na onda 279 (fila) — nao duplicado aqui.
// Sem flip de modulo: so erro != vazio. Vazio real continua [].

const db = vi.hoisted(() => {
  const state: {
    result: { data: unknown[] | null; error: { message: string; code?: string } | null };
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
  ]) {
    builder[method] = () => builder;
  }
  builder.then = (
    resolve: (value: typeof state.result) => void,
  ) => resolve(state.result);
  return { state, from: vi.fn(() => builder) };
});

vi.mock("@/integrations/supabase", () => ({ supabase: { from: db.from } }));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));
vi.mock("@/core/location", () => ({
  applyTerritoryFilter: (query: unknown) => query,
}));
vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: {},
}));
vi.mock("@/core/posts/services", () => ({ postService: {} }));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {},
}));
vi.mock("@/core/professional/services/ProfessionalUrlService", () => ({
  ProfessionalUrlService: {},
}));

import { CommunityExperienceRepository } from "@/core/community-experience/repositories/CommunityExperienceRepository";
import { searchPublicPosts } from "@/core/posts/services/posts.queries";
import { workOpportunitiesService } from "@/core/work-opportunities/services/WorkOpportunitiesService";

const read = (path: string) => readFileSync(path, "utf8");

beforeEach(() => {
  db.from.mockClear();
  db.state.result = { data: [], error: null };
});

describe("buckets pausados da busca: erro != vazio (onda 287B)", () => {
  it("comunidades: erro da query rejeita, nunca resolve []", async () => {
    db.state.result = {
      data: null,
      error: { message: "communities unavailable", code: "XX000" },
    };
    await expect(
      CommunityExperienceRepository.searchPublicCommunities("pituba"),
    ).rejects.toMatchObject({ message: "communities unavailable" });
  });

  it("posts: erro da query rejeita, nunca resolve []", async () => {
    db.state.result = {
      data: null,
      error: { message: "posts unavailable", code: "XX000" },
    };
    await expect(searchPublicPosts("pituba")).rejects.toThrow(
      "posts unavailable",
    );
  });

  it("oportunidades: erro da query rejeita, nunca resolve []", async () => {
    db.state.result = {
      data: null,
      error: { message: "opportunities unavailable", code: "XX000" },
    };
    await expect(
      workOpportunitiesService.listPublicOpportunityCards({
        search: "pituba",
      }),
    ).rejects.toThrow("opportunities unavailable");
  });

  it("vazio real continua [] nos tres buckets (sem erro, sem resultado)", async () => {
    await expect(
      CommunityExperienceRepository.searchPublicCommunities("pituba"),
    ).resolves.toEqual([]);
    await expect(searchPublicPosts("pituba")).resolves.toEqual([]);
    await expect(
      workOpportunitiesService.listPublicOpportunityCards({
        search: "pituba",
      }),
    ).resolves.toEqual([]);
  });

  it("pagina de oportunidades distingue erro de vazio, com retry e stale", () => {
    const page = read(
      "src/modules/work-opportunities/pages/WorkOpportunitiesPage.tsx",
    );
    expect(page).toContain("isError");
    expect(page).toContain("Não foi possível carregar as oportunidades");
    expect(page).toContain("Tentar novamente");
    // vazio real continua existindo
    expect(page).toContain("Nenhuma oportunidade encontrada");
    // erro com lista anterior nao apaga a lista (aviso stale)
    expect(page).toContain("última lista carregada");
  });
});
