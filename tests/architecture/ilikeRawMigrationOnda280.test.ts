import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 280: resíduo de .ilike/.like/.or crus com entrada do usuário
// fora do SSOT sqlSanitization (slug/username/busca e interpolação
// no .or()). Contrato: %, _, * (alias PostgREST de %), vírgula e
// parênteses do usuário nunca chegam crus ao PostgREST; termo só de
// wildcards não gera filtro curinga ("%%"/"%" casando tudo).

const state = vi.hoisted(() => ({
  like: [] as Array<[string, string]>,
  ilike: [] as Array<[string, string]>,
  or: [] as string[],
  data: [] as unknown[],
  singleData: null as unknown,
}));

vi.mock("@/integrations/supabase", () => {
  const builder: Record<string, unknown> = {};
  for (const method of [
    "select",
    "eq",
    "neq",
    "in",
    "gte",
    "lte",
    "order",
    "range",
    "limit",
  ]) {
    builder[method] = () => builder;
  }
  builder.like = (column: string, pattern: string) => {
    state.like.push([column, pattern]);
    return builder;
  };
  builder.ilike = (column: string, pattern: string) => {
    state.ilike.push([column, pattern]);
    return builder;
  };
  builder.or = (filter: string) => {
    state.or.push(filter);
    return builder;
  };
  builder.maybeSingle = async () => ({ data: state.singleData, error: null });
  builder.single = async () => ({ data: state.singleData, error: null });
  builder.then = (
    resolve: (value: { data: unknown[]; error: null; count: number }) => void,
  ) => resolve({ data: state.data, error: null, count: state.data.length });
  return {
    supabase: { from: () => builder },
    insertLooseRow: async () => ({ error: null }),
    selectLooseRows: async () => ({ data: [], error: null }),
  };
});

vi.mock("@/core/location", () => ({
  applyTerritoryFilter: (query: unknown) => query,
}));
vi.mock("@/core/reviews", () => ({ ReviewsService: {} }));
vi.mock("@/core/public-identity", () => ({
  PublicIdentityService: { normalize: (value: string) => value },
}));
vi.mock("@/core/contact", () => ({ EntityContactService: {} }));
vi.mock("@/core/analytics/services/PublicViewTrackingService", () => ({
  PublicViewTrackingService: {},
}));
vi.mock("@/core/engagement/services/ProfileSavedEntityService", () => ({
  ProfileSavedEntityService: {},
}));
vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: {},
}));
vi.mock("@/core/realtime", () => ({ realtimeService: {} }));

import { listCanonicalSlugsByPrefix } from "@/core/business/services/business.slug-queries";
import { VagasService } from "@/core/classifieds/jobs/services/VagasService";
import { FamilyService } from "@/core/family/services/FamilyService";
import { QueryBuilder } from "@/core/infrastructure/database/query-builders/QueryBuilder";
import { LocationRepositorySupabase } from "@/core/location/repositories/LocationRepositorySupabase";
import { LocationType } from "@/core/location/types";
import {
  getProfessionalSimilarSlugs,
  getProfessionals,
} from "@/core/professional/services/professional.queries";
import { CommunicationChannelIdentityAdapter } from "@/core/public-identity/adapters/CommunicationChannelIdentityAdapter";

describe("ILIKE/.or crus migrados ao SSOT (onda 280)", () => {
  beforeEach(() => {
    state.like.length = 0;
    state.ilike.length = 0;
    state.or.length = 0;
    state.data = [];
    state.singleData = null;
  });

  it("prefixo de slug de empresa tira %, _, *, vírgula e parênteses", async () => {
    await listCanonicalSlugsByPrefix("p*d%_a,(x)");
    expect(state.like).toEqual([["slug", "pdax%"]]);
  });

  it("prefixo de slug só de wildcards não lista slugs", async () => {
    await expect(listCanonicalSlugsByPrefix("*%_")).resolves.toEqual([]);
    expect(state.like).toHaveLength(0);
  });

  it("slugs similares de profissional passam pelo SSOT", async () => {
    await getProfessionalSimilarSlugs("jo*%_ao),x");
    expect(state.ilike).toEqual([["slug", "joaox%"]]);
    await expect(getProfessionalSimilarSlugs("*")).resolves.toEqual([]);
    expect(state.ilike).toHaveLength(1);
  });

  it("busca de profissional só de wildcards não vira %%", async () => {
    await getProfessionals({ search: "*%_" });
    expect(state.ilike).toHaveLength(0);
    await getProfessionals({ search: "m*ria" });
    // Busca multi-campo (299B) vai pelo .or() do SSOT, sem ilike cru.
    expect(state.ilike).toHaveLength(0);
    expect(state.or.some((filter) => filter.includes("professional_name.ilike.%mria%"))).toBe(true);
  });

  it("slug similar de canal de comunicação sem wildcard cru", async () => {
    const adapter = new CommunicationChannelIdentityAdapter();
    await adapter.getExistingSimilar("canal*%_x,(y)");
    expect(state.ilike).toEqual([["slug", "canal-xy%"]]);
  });

  it("estado por nome: wildcard não casa qualquer estado", async () => {
    const repo = new LocationRepositorySupabase();
    await expect(repo.findActiveStateByName("%_*")).resolves.toBeNull();
    expect(state.ilike).toHaveLength(0);
    await repo.findActiveStateByName("Bahia%*");
    expect(state.ilike).toEqual([["name", "Bahia"]]);
  });

  it("prefixo de geographic_path com código do usuário sanitizado", async () => {
    const repo = new LocationRepositorySupabase();
    await repo.findActiveByTypesAndPathPrefix(
      [LocationType.CITY],
      "/br/b%a_*/",
    );
    expect(state.like).toEqual([["geographic_path", "/br/ba/%"]]);
  });

  it("vagas relacionadas: categoria/tags gravadas não injetam no .or()", async () => {
    state.singleData = {
      categoria: "tech),id.neq.0",
      tags: ["a,b", "c{d}", "*"],
    };
    await VagasService.getVagasRelacionadas("vaga-1", "loc-1", 3);
    expect(state.or).toEqual([
      "categoria.eq.techid.neq.0,tags.ov.{ab,cd}",
    ]);
  });

  it("QueryBuilder genérico monta padrão pelo SSOT, sem curinga", async () => {
    const seen: Array<[string, string]> = [];
    const fakeBuilder: Record<string, unknown> = {};
    for (const method of ["select", "eq", "neq", "gt", "gte", "lt", "lte", "in", "order", "range", "insert", "update", "delete"]) {
      fakeBuilder[method] = () => fakeBuilder;
    }
    fakeBuilder.like = (column: string, pattern: string) => {
      seen.push([column, pattern]);
      return fakeBuilder;
    };
    fakeBuilder.ilike = (column: string, pattern: string) => {
      seen.push([column, pattern]);
      return fakeBuilder;
    };
    fakeBuilder.then = (
      resolve: (value: { data: unknown[]; error: null }) => void,
    ) => resolve({ data: [], error: null });
    const qb = new QueryBuilder({ from: () => fakeBuilder } as never);

    await qb.findAll("t", [
      { field: "name", operator: "ilike", value: "p*daria,(x)" },
      { field: "name", operator: "like", value: "*%_" },
    ]);
    // "_" restante é o wildcard de acento do próprio SSOT.
    expect(seen).toEqual([["name", "%pd_r__x%"]]);
  });

  it("FamilyService: userId cru não injeta cláusula no .or()", async () => {
    const seen: string[] = [];
    const fakeBuilder: Record<string, unknown> = {};
    fakeBuilder.select = () => fakeBuilder;
    fakeBuilder.or = (filter: string) => {
      seen.push(filter);
      return fakeBuilder;
    };
    fakeBuilder.then = (
      resolve: (value: { data: unknown[]; error: null }) => void,
    ) => resolve({ data: [], error: null });
    const client = { from: () => fakeBuilder };

    await FamilyService.getCoverageSummaryByUserId(
      "x),parent_id.neq.0",
      client as never,
    );
    expect(seen).toEqual([
      "parent_id.eq.xparentid.neq.0,child_id.eq.xparentid.neq.0",
    ]);
  });
});
