import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 12 (lane mutações): a trava v1 era cega ao cliente tipado
// `.from<T>(...)` — o texto é `.from<`, não `.from(`, e a trava exigia o
// literal `.from(`. A varredura com a detecção corrigida revelou 13
// mutações de linha única sem confirmação de linha afetada (sucesso
// falso quando o RLS filtra a linha: error=null, 0 linhas, chamador
// comemora). Esta spec prova o comportamento corrigido de cada uma;
// a classe inteira fica travada pela trava v2 em
// tests/regression/mutations-affected-row-guard.test.ts.

const state = vi.hoisted(() => ({
  mutation: { data: [] as unknown, error: null as unknown },
  single: { data: null as unknown, error: null as unknown },
  builders: [] as Array<{ table: string; mutated: boolean; selected: boolean }>,
}));

function makeBuilder(table: string) {
  const flags = { table, mutated: false, selected: false };
  state.builders.push(flags);
  const b: Record<string, unknown> = {};
  for (const m of ["eq", "neq", "in", "is", "or", "order", "limit", "gte", "lte", "lt", "gt", "ilike", "match"]) {
    b[m] = vi.fn(() => b);
  }
  for (const m of ["update", "delete", "insert", "upsert"]) {
    b[m] = vi.fn(() => {
      flags.mutated = true;
      return b;
    });
  }
  b.select = vi.fn(() => {
    flags.selected = true;
    return b;
  });
  b.single = vi.fn(() => Promise.resolve(state.single));
  b.maybeSingle = vi.fn(() => Promise.resolve(state.single));
  b.then = (
    res: (v: { data: unknown; error: unknown }) => unknown,
    rej?: (e: unknown) => unknown,
  ) => Promise.resolve(flags.mutated ? state.mutation : state.single).then(res, rej);
  return b;
}

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn((table: string) => makeBuilder(table)),
    rpc: vi.fn(async () => ({ data: null, error: null })),
  },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getRequiredActiveProfile: vi.fn(async () => ({ id: "profile-1" })),
    getActiveProfile: vi.fn(async () => ({ id: "profile-1" })),
  },
}));
vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: { getCurrentUser: vi.fn(async () => ({ id: "user-1" })) },
}));
vi.mock("@/core/posts/services", () => ({ postService: {} }));
vi.mock("@/core/professional/services/ProfessionalUrlService", () => ({
  ProfessionalUrlService: {},
}));
vi.mock("@/core/media/services/MediaService", () => ({
  mediaService: { uploadMediaAsset: vi.fn() },
}));
vi.mock("@/core/infrastructure/edge-functions/edgeFunctionBroker", () => ({
  invokeNullableSupabaseBroker: vi.fn(async () => null),
}));
vi.mock("@/core/location/repositories/createLocationRepository", () => ({
  createLocationRepository: vi.fn(() => ({
    findById: vi.fn(async () => null),
  })),
}));

import { alertService } from "@/core/alerts/services/AlertService";
import { BusinessHoursService } from "@/core/business/BusinessHoursService";
import { LostFoundService } from "@/core/community-lost-found/services/LostFoundService";
import { QueryBuilder } from "@/core/infrastructure/database/query-builders/QueryBuilder";
import { LocationAdminService } from "@/core/location/services/LocationAdminService";
import { deletePost, deletePostByAuthor } from "@/core/posts/services/posts.mutations";
import { PricingService } from "@/core/pricing/services/PricingService";
import { SocialGroupInteractionsService } from "@/core/social/services/SocialGroupInteractionsService";
import { WorkOpportunitiesService } from "@/core/work-opportunities/services/WorkOpportunitiesService";

function lastMutationBuilder() {
  return [...state.builders].reverse().find((b) => b.mutated);
}

describe("onda 12: mutações via cliente tipado confirmam a linha afetada", () => {
  beforeEach(() => {
    state.mutation = { data: [], error: null };
    state.single = { data: null, error: null };
    state.builders = [];
  });

  it("resolveAlert: 0 linhas não finge alerta resolvido", async () => {
    await expect(alertService.resolveAlert("a-404")).rejects.toThrow(/not found/i);
    expect(lastMutationBuilder()?.selected).toBe(true);
  });

  it("resolveAlert: 1 linha resolve", async () => {
    state.mutation = { data: [{ id: "a-1" }], error: null };
    await expect(alertService.resolveAlert("a-1")).resolves.toBeUndefined();
  });

  it("deleteException: 0 linhas não finge exceção apagada", async () => {
    const result = await BusinessHoursService.deleteException("e-404");
    expect(result.data).toBeNull();
    expect(result.error).toMatch(/not found/i);
  });

  it("deleteException: 1 linha apaga", async () => {
    state.mutation = { data: [{ id: "e-1" }], error: null };
    const result = await BusinessHoursService.deleteException("e-1");
    expect(result).toEqual({ data: true, error: null });
  });

  it("toggleResolved: escrita filtrada pelo RLS retorna false", async () => {
    state.single = { data: { id: "lf-1", resolvido: false }, error: null };
    await expect(LostFoundService.toggleResolved("lf-1")).resolves.toBe(false);
  });

  it("toggleResolved: 1 linha alterna e retorna true", async () => {
    state.single = { data: { id: "lf-1", resolvido: false }, error: null };
    state.mutation = { data: [{ id: "lf-1" }], error: null };
    await expect(LostFoundService.toggleResolved("lf-1")).resolves.toBe(true);
  });

  it("deletePost: 0 linhas não finge post deletado", async () => {
    await expect(deletePost("p-404")).rejects.toThrow(/nao encontrado/i);
    expect(lastMutationBuilder()?.selected).toBe(true);
  });

  it("deletePost: 1 linha deleta", async () => {
    state.mutation = { data: [{ id: "p-1" }], error: null };
    await expect(deletePost("p-1")).resolves.toBeUndefined();
  });

  it("deletePostByAuthor: escrita filtrada não finge sucesso", async () => {
    state.single = { data: { author_profile_id: "profile-1" }, error: null };
    await expect(deletePostByAuthor("p-1", "profile-1")).rejects.toThrow(
      /nao encontrado/i,
    );
  });

  it("deletePostByAuthor: 1 linha deleta", async () => {
    state.single = { data: { author_profile_id: "profile-1" }, error: null };
    state.mutation = { data: [{ id: "p-1" }], error: null };
    await expect(deletePostByAuthor("p-1", "profile-1")).resolves.toBeUndefined();
  });

  it("updateRule: 0 linhas lança notFound em vez de limpar o cache", async () => {
    await expect(
      PricingService.getInstance().updateRule("r-404", { name: "Nova" }, "admin-1"),
    ).rejects.toThrow(/not found/i);
  });

  it("updateRule: 1 linha atualiza", async () => {
    state.mutation = { data: [{ id: "r-1" }], error: null };
    await expect(
      PricingService.getInstance().updateRule("r-1", { name: "Nova" }, "admin-1"),
    ).resolves.toBeUndefined();
  });

  it("markOpportunityAsResolved: 0 linhas retorna false", async () => {
    await expect(
      WorkOpportunitiesService.markOpportunityAsResolved("o-404"),
    ).resolves.toBe(false);
  });

  it("markOpportunityAsResolved: 1 linha retorna true", async () => {
    state.mutation = { data: [{ id: "o-1" }], error: null };
    await expect(
      WorkOpportunitiesService.markOpportunityAsResolved("o-1"),
    ).resolves.toBe(true);
  });

  it("updateLocation sem metadata: 0 linhas não finge atualização", async () => {
    await expect(
      LocationAdminService.updateLocation("loc-404", { name: "Novo nome" }),
    ).rejects.toThrow(/not found/i);
    expect(lastMutationBuilder()?.selected).toBe(true);
  });

  it("updateLocation sem metadata: 1 linha atualiza", async () => {
    state.mutation = { data: [{ id: "loc-1" }], error: null };
    await expect(
      LocationAdminService.updateLocation("loc-1", { name: "Novo nome" }),
    ).resolves.toBeUndefined();
  });

  it("updateGroupMemberRole: 0 linhas reporta falha", async () => {
    const result = await SocialGroupInteractionsService.updateGroupMemberRole(
      "g-1",
      "profile-2",
      "admin",
    );
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/não encontrado/i);
  });

  it("updateGroupMemberRole: 1 linha confirma", async () => {
    state.mutation = { data: [{ member_profile_id: "profile-2" }], error: null };
    const result = await SocialGroupInteractionsService.updateGroupMemberRole(
      "g-1",
      "profile-2",
      "admin",
    );
    expect(result.success).toBe(true);
  });

  it("deleteGroupMessage: 0 linhas reporta falha", async () => {
    const result = await SocialGroupInteractionsService.deleteGroupMessage("m-404");
    expect(result.success).toBe(false);
  });

  it("deleteGroupMessage: 1 linha confirma", async () => {
    state.mutation = { data: [{ id: "m-1" }], error: null };
    const result = await SocialGroupInteractionsService.deleteGroupMessage("m-1");
    expect(result.success).toBe(true);
  });

  it("updateGroupMessage: 0 linhas reporta falha", async () => {
    const result = await SocialGroupInteractionsService.updateGroupMessage(
      "m-404",
      "texto",
    );
    expect(result.success).toBe(false);
  });

  it("updateGroupMessage: 1 linha confirma", async () => {
    state.mutation = { data: [{ id: "m-1" }], error: null };
    const result = await SocialGroupInteractionsService.updateGroupMessage(
      "m-1",
      "texto",
    );
    expect(result.success).toBe(true);
  });

  it("updateGroupMessageReportStatus: 0 linhas reporta falha", async () => {
    const result =
      await SocialGroupInteractionsService.updateGroupMessageReportStatus(
        "rep-404",
        "resolved",
      );
    expect(result.success).toBe(false);
  });

  it("updateGroupMessageReportStatus: 1 linha confirma", async () => {
    state.mutation = { data: [{ id: "rep-1" }], error: null };
    const result =
      await SocialGroupInteractionsService.updateGroupMessageReportStatus(
        "rep-1",
        "resolved",
      );
    expect(result.success).toBe(true);
  });

  it("QueryBuilder.delete: 0 linhas lança NOT_FOUND (raiz do BaseRepository)", async () => {
    const qb = new QueryBuilder(
      { from: (table: string) => makeBuilder(table) } as never,
    );
    await expect(qb.delete("posts", "p-404")).rejects.toThrow(/not found/i);
    expect(lastMutationBuilder()?.selected).toBe(true);
  });

  it("QueryBuilder.delete: 1 linha apaga", async () => {
    state.mutation = { data: [{ id: "p-1" }], error: null };
    const qb = new QueryBuilder(
      { from: (table: string) => makeBuilder(table) } as never,
    );
    await expect(qb.delete("posts", "p-1")).resolves.toBeUndefined();
  });
});
