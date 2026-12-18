import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

// Onda 328B — comentários de Achados & Perdidos truncados sem aviso.
// getComments pedia limit(100) ascendente e devolvia só o array: com 150
// comentários o detalhe afirmava "Comentários (100)" como total e os 50
// mais recentes sumiam — inclusive o recém-enviado pelo próprio usuário
// (toast "Comentário enviado!" + recarga das 100 primeiras).

const state: { rows: unknown[]; limitArg: number | null } = {
  rows: [],
  limitArg: null,
};

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          order: () => ({
            limit: (value: number) => {
              state.limitArg = value;
              return Promise.resolve({ data: state.rows, error: null });
            },
          }),
        }),
      }),
    }),
  },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/core/media/services/MediaService", () => ({
  mediaService: { uploadMediaAsset: vi.fn() },
}));

import { lostFoundService } from "@/core/community-lost-found/services/LostFoundService";
import { COMMUNITY_RUNTIME_LIMITS } from "@/shared/constants/communityRuntime";

const MAX = COMMUNITY_RUNTIME_LIMITS.LOST_FOUND_COMMENTS_MAX;
const row = (i: number) => ({
  id: `c${i}`,
  post_id: "p1",
  autor_id: "a1",
  conteudo: `comentário ${i}`,
  created_at: "2026-01-01T00:00:00Z",
});

describe("getComments — truncamento sinalizado (onda 328B)", () => {
  it("pede página+1 e sinaliza truncated sem exibir o item extra", async () => {
    state.rows = Array.from({ length: MAX + 1 }, (_, i) => row(i));
    const result = await lostFoundService.getComments("p1");
    expect(state.limitArg).toBe(MAX + 1);
    expect(result.truncated).toBe(true);
    expect(result.items).toHaveLength(MAX);
    expect(result.items[MAX - 1].id).toBe(`c${MAX - 1}`);
  });

  it("página exatamente cheia ou parcial não inventa truncated", async () => {
    state.rows = Array.from({ length: MAX }, (_, i) => row(i));
    expect(await lostFoundService.getComments("p1")).toMatchObject({
      truncated: false,
    });
    state.rows = [row(0)];
    const partial = await lostFoundService.getComments("p1");
    expect(partial.truncated).toBe(false);
    expect(partial.items).toHaveLength(1);
  });

  it("detalhe mostra '+' no contador e aviso de comentários ocultos", () => {
    const page = readFileSync(
      "src/core/community-lost-found/pages/AchadoPerdidoDetailPage.tsx",
      "utf8",
    );
    expect(page).toContain("commentsTruncated");
    expect(page).toContain("comentários mais");
    expect(page).toContain("recentes não estão exibidos.");
  });
});
