import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 284B — Comunidade (grupos): erro != vazio / nao-encontrado.
// getGroupsPage engolia qualquer falha da RPC e devolvia lista vazia
// com total 0 (a pagina mostrava "nenhum grupo" numa queda), resposta
// malformada virava pagina vazia, has_more sem next_offset virava
// truncamento silencioso e filtro grande era cortado sem sinal.
// getGroupById devolvia null tanto para "nao existe" quanto para erro.

const rpc = vi.fn();
const single = vi.fn();

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    rpc: (...args: unknown[]) => rpc(...args),
    from: () => ({
      select: () => ({
        eq: () => ({ single: () => single() }),
      }),
    }),
  },
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getRequiredActiveProfile: vi.fn(async () => ({ id: "profile-1" })),
  },
}));

vi.mock("@/shared/utils/errorTracking", () => ({
  trackError: vi.fn(),
}));

import { CommunityGroupsService } from "./CommunityGroupsService";

const group = {
  id: "33333333-3333-4333-8333-333333333333",
  name: "Avisos da Santa Cruz",
  description: null,
  category: "avisos",
  members_count: 3,
  created_at: "2026-01-01T00:00:00Z",
  created_by: "profile-1",
};

describe("CommunityGroupsService.getGroupsPage — erro nao vira vazio", () => {
  beforeEach(() => {
    rpc.mockReset();
    single.mockReset();
  });

  it("erro da RPC propaga (nao devolve lista vazia/total 0)", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    await expect(CommunityGroupsService.getGroupsPage({})).rejects.toThrow(
      "boom",
    );
  });

  it("pagina valida passa intacta, inclusive vazia legitima", async () => {
    rpc.mockResolvedValue({
      data: { items: [group], total_count: 1, has_more: false, next_offset: null },
      error: null,
    });
    await expect(CommunityGroupsService.getGroupsPage({})).resolves.toEqual({
      items: [group],
      totalCount: 1,
      hasMore: false,
      nextOffset: null,
    });

    rpc.mockResolvedValue({
      data: { items: [], total_count: 0, has_more: false, next_offset: null },
      error: null,
    });
    await expect(CommunityGroupsService.getGroupsPage({})).resolves.toEqual({
      items: [],
      totalCount: 0,
      hasMore: false,
      nextOffset: null,
    });
  });

  it("resposta malformada falha em vez de virar pagina vazia", async () => {
    for (const data of [
      null,
      {},
      { items: "x", total_count: 0, has_more: false, next_offset: null },
      { items: [], total_count: "0", has_more: false, next_offset: null },
      { items: [], total_count: 0, has_more: "nao", next_offset: null },
    ]) {
      rpc.mockResolvedValue({ data, error: null });
      await expect(CommunityGroupsService.getGroupsPage({})).rejects.toThrow(
        /inválida|invalida/i,
      );
    }
  });

  it("has_more sem next_offset utilizavel e truncamento sinalizado, nao fim silencioso", async () => {
    for (const next_offset of [null, 0, -1, Number.NaN]) {
      rpc.mockResolvedValue({
        data: { items: [group], total_count: 9, has_more: true, next_offset },
        error: null,
      });
      await expect(CommunityGroupsService.getGroupsPage({})).rejects.toThrow(
        /inválida|invalida/i,
      );
    }
  });

  it("filtro acima do teto da RPC nao e cortado em silencio", async () => {
    rpc.mockResolvedValue({
      data: { items: [], total_count: 0, has_more: false, next_offset: null },
      error: null,
    });
    await expect(
      CommunityGroupsService.getGroupsPage({
        groupIds: Array.from({ length: 501 }, (_, i) => `g-${i}`),
      }),
    ).rejects.toThrow(/500/);
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("CommunityGroupsService.getGroupById — erro != nao encontrado", () => {
  beforeEach(() => {
    rpc.mockReset();
    single.mockReset();
  });

  it("PGRST116 (sem linha) devolve null", async () => {
    single.mockResolvedValue({
      data: null,
      error: { message: "no rows", code: "PGRST116" },
    });
    await expect(
      CommunityGroupsService.getGroupById(group.id),
    ).resolves.toBeNull();
  });

  it("erro de leitura propaga em vez de fingir grupo inexistente", async () => {
    single.mockResolvedValue({
      data: null,
      error: { message: "permission denied", code: "42501" },
    });
    await expect(
      CommunityGroupsService.getGroupById(group.id),
    ).rejects.toThrow("permission denied");
  });

  it("grupo encontrado passa normalizado", async () => {
    single.mockResolvedValue({ data: group, error: null });
    await expect(
      CommunityGroupsService.getGroupById(group.id),
    ).resolves.toEqual(group);
  });
});
