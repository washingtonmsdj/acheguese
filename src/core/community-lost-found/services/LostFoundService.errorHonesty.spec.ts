import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 286B (Comunidade/Achados): leituras do detalhe engoliam erro —
// getPostById devolvia null (UI afirmava "Publicação não encontrada") e
// getComments devolvia [] (UI afirmava "Nenhum comentário ainda" com
// contador 0), além de truncar em LOST_FOUND_COMMENTS_MAX sem sinalizar.
// Erro propaga; null/[] só para ausência/vazio legítimos.

const state = vi.hoisted(() => ({
  single: { data: null as unknown, error: null as unknown },
  rows: { data: [] as unknown, error: null as unknown },
  limitCalls: [] as number[],
}));

function makeBuilder() {
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "in", "or", "order", "insert", "update"]) {
    b[m] = vi.fn(() => b);
  }
  b.limit = vi.fn((value: number) => {
    state.limitCalls.push(value);
    return b;
  });
  b.maybeSingle = vi.fn(() => Promise.resolve(state.single));
  b.single = vi.fn(() => Promise.resolve(state.single));
  b.then = (
    res: (v: { data: unknown; error: unknown }) => unknown,
    rej?: (e: unknown) => unknown,
  ) => Promise.resolve(state.rows).then(res, rej);
  return b;
}

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: vi.fn(() => makeBuilder()) },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock("@/core/media/services/MediaService", () => ({
  mediaService: { uploadMediaAsset: vi.fn() },
}));

import { lostFoundService } from "@/core/community-lost-found/services/LostFoundService";
import { COMMUNITY_RUNTIME_LIMITS } from "@/shared/constants/communityRuntime";

const dbError = { code: "57014", message: "statement timeout" };

describe("onda 286B: LostFoundService erro ≠ ausência/vazio", () => {
  beforeEach(() => {
    state.single = { data: null, error: null };
    state.rows = { data: [], error: null };
    state.limitCalls = [];
  });

  it("getPostById: erro do banco propaga (não vira 'não encontrada')", async () => {
    state.single = { data: null, error: dbError };
    await expect(lostFoundService.getPostById("lf-1")).rejects.toEqual(dbError);
  });

  it("getPostById: ausência legítima continua null", async () => {
    state.single = { data: null, error: null };
    await expect(lostFoundService.getPostById("lf-404")).resolves.toBeNull();
  });

  it("getPostById: linha existente é devolvida", async () => {
    state.single = { data: { id: "lf-1", resolvido: false }, error: null };
    await expect(lostFoundService.getPostById("lf-1")).resolves.toEqual({
      id: "lf-1",
      resolvido: false,
    });
  });

  it("getComments: erro do banco propaga (não vira lista vazia)", async () => {
    state.rows = { data: null, error: dbError };
    await expect(lostFoundService.getComments("lf-1")).rejects.toEqual(dbError);
  });

  it("getComments: vazio legítimo continua vazio, sem truncamento", async () => {
    state.rows = { data: [], error: null };
    await expect(lostFoundService.getComments("lf-1")).resolves.toEqual({
      items: [],
      truncated: false,
    });
  });

  it("getComments: teto+1 sinaliza truncamento e corta no teto", async () => {
    const max = COMMUNITY_RUNTIME_LIMITS.LOST_FOUND_COMMENTS_MAX;
    const rows = Array.from({ length: max + 1 }, (_, i) => ({
      id: `c-${i}`,
      post_id: "lf-1",
      autor_id: "a-1",
      conteudo: `comentário ${i}`,
      created_at: "2026-12-18T00:00:00.000Z",
    }));
    state.rows = { data: rows, error: null };
    const result = await lostFoundService.getComments("lf-1");
    expect(result.truncated).toBe(true);
    expect(result.items).toHaveLength(max);
    expect(state.limitCalls).toContain(max + 1);
  });

  it("getComments: exatamente no teto não é truncamento", async () => {
    const max = COMMUNITY_RUNTIME_LIMITS.LOST_FOUND_COMMENTS_MAX;
    const rows = Array.from({ length: max }, (_, i) => ({
      id: `c-${i}`,
      post_id: "lf-1",
      autor_id: "a-1",
      conteudo: `comentário ${i}`,
      created_at: "2026-12-18T00:00:00.000Z",
    }));
    state.rows = { data: rows, error: null };
    const result = await lostFoundService.getComments("lf-1");
    expect(result.truncated).toBe(false);
    expect(result.items).toHaveLength(max);
  });

  it("toggleResolved: erro ao reler o post não finge sucesso", async () => {
    state.single = { data: null, error: dbError };
    // Onda 305B: erro propaga, nunca false/sucesso fingido.
    await expect(lostFoundService.toggleResolved("lf-1")).rejects.toEqual(dbError);
  });
});
