import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 305B — escrita honesta de Achados & Perdidos.
// createComment engolia o erro e devolvia null: o detalhe limpava o
// texto e afirmava "Comentário enviado!" sem persistência (catch morto).
// toggleResolved devolvia false em erro/0 linhas e a página afirmava
// "Marcado como resolvido!" em qualquer desfecho. createPost idem (null).
// Contrato: erro propaga; false só para ausente/0 linhas no toggle.

const state = {
  insertError: null as { message: string } | null,
  updateRows: [{ id: "post-1" }] as Array<{ id: string }>,
  updateError: null as { message: string } | null,
  currentPost: { id: "post-1", resolvido: false } as
    | { id: string; resolvido: boolean }
    | null,
};

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => ({
      insert: () => ({
        select: () => ({
          single: () =>
            Promise.resolve(
              state.insertError
                ? { data: null, error: state.insertError }
                : { data: { id: "row-1" }, error: null },
            ),
        }),
      }),
      select: () => ({
        eq: () => ({
          maybeSingle: () =>
            Promise.resolve({ data: state.currentPost, error: null }),
        }),
      }),
      update: () => ({
        eq: () => ({
          select: () =>
            Promise.resolve(
              state.updateError
                ? { data: null, error: state.updateError }
                : { data: state.updateRows, error: null },
            ),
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

const validPost = {
  tipo: "perdido",
  titulo: "Chaves perdidas",
  descricao: "Chaveiro azul com tres chaves",
  categoria: "chaves",
  local_perdido: "Praca central",
  data_perdido: "2026-01-02",
  imagens: [],
  location_id: "22222222-2222-4222-8222-222222222222",
} as never;

describe("LostFoundService — escrita não afirma sucesso falso", () => {
  beforeEach(() => {
    state.insertError = null;
    state.updateRows = [{ id: "post-1" }];
    state.updateError = null;
    state.currentPost = { id: "post-1", resolvido: false };
  });

  it("createComment propaga erro do insert (não devolve null)", async () => {
    state.insertError = { message: "rls denied" };
    await expect(
      lostFoundService.createComment({
        post_id: "11111111-1111-4111-8111-111111111111",
        conteudo: "Vi perto da praca",
      }),
    ).rejects.toMatchObject({ message: "rls denied" });
  });

  it("createPost propaga erro do insert (não devolve null)", async () => {
    state.insertError = { message: "insert failed" };
    await expect(lostFoundService.createPost(validPost)).rejects.toMatchObject(
      { message: "insert failed" },
    );
  });

  it("toggleResolved propaga erro do update; false só sem linha afetada", async () => {
    state.updateError = { message: "update failed" };
    await expect(lostFoundService.toggleResolved("post-1")).rejects.toMatchObject(
      { message: "update failed" },
    );

    state.updateError = null;
    state.updateRows = [];
    await expect(lostFoundService.toggleResolved("post-1")).resolves.toBe(false);

    state.currentPost = null;
    await expect(lostFoundService.toggleResolved("post-1")).resolves.toBe(false);
  });

  it("sucesso real continua sucesso", async () => {
    await expect(lostFoundService.toggleResolved("post-1")).resolves.toBe(true);
    await expect(
      lostFoundService.createComment({
        post_id: "11111111-1111-4111-8111-111111111111",
        conteudo: "Vi perto da praca",
      }),
    ).resolves.toMatchObject({ id: "row-1" });
  });
});
