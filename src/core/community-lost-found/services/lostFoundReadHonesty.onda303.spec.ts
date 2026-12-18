import { readFileSync } from "node:fs";

import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 303B — erro de leitura ≠ vazio/não encontrado (Achados & Perdidos).
//
// getPostById devolvia null em qualquer erro (a página mostrava
// "Publicação não encontrada") e getComments devolvia [] em qualquer
// erro (a página mostrava "Nenhum comentário ainda"), enquanto
// getPostsPage já propagava. Agora as duas leituras propagam, null/[]
// só em leitura bem-sucedida sem linha/comentários, e a página tem
// estado de erro próprio (com nova tentativa) distinto de 404/vazio.

type Result = { data: unknown; error: { message: string } | null };

const state: { post: Result; comments: Result } = {
  post: { data: null, error: null },
  comments: { data: [], error: null },
};

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: (table: string) => {
      const builder: Record<string, unknown> = {};
      for (const method of ["select", "eq", "order", "limit"]) {
        builder[method] = () => builder;
      }
      builder.maybeSingle = () => Promise.resolve(state.post);
      builder.then = (
        onFulfilled: (value: Result) => unknown,
        onRejected?: (reason: unknown) => unknown,
      ) =>
        Promise.resolve(
          table === "lost_found_comments" ? state.comments : state.post,
        ).then(onFulfilled, onRejected);
      return builder;
    },
  },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/core/media/services/MediaService", () => ({
  mediaService: { uploadMediaAsset: vi.fn() },
}));

import { lostFoundService } from "@/core/community-lost-found/services/LostFoundService";

const fakePost = {
  id: "11111111-1111-4111-8111-111111111111",
  autor_id: "p1",
  tipo: "perdido",
  titulo: "Chaves perdidas",
  descricao: "Chaveiro azul com tres chaves",
  categoria: "chaves",
  resolvido: false,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};
const fakeComment = {
  id: "c1",
  post_id: fakePost.id,
  autor_id: "p1",
  conteudo: "Vi perto da praca",
  created_at: "2026-01-01T00:00:00Z",
};

describe("LostFoundService — leitura honesta (onda 303B)", () => {
  beforeEach(() => {
    state.post = { data: null, error: null };
    state.comments = { data: [], error: null };
  });

  it("getPostById: erro de leitura propaga (não vira null/404)", async () => {
    state.post = { data: null, error: { message: "db down" } };
    await expect(lostFoundService.getPostById(fakePost.id)).rejects.toEqual({
      message: "db down",
    });
  });

  it("getPostById: sem linha em leitura ok devolve null; com linha devolve a linha", async () => {
    await expect(lostFoundService.getPostById(fakePost.id)).resolves.toBeNull();
    state.post = { data: fakePost, error: null };
    await expect(lostFoundService.getPostById(fakePost.id)).resolves.toEqual(
      fakePost,
    );
  });

  it("getComments: erro de leitura propaga (não vira []/sem comentários)", async () => {
    state.comments = { data: null, error: { message: "db down" } };
    await expect(lostFoundService.getComments(fakePost.id)).rejects.toEqual({
      message: "db down",
    });
  });

  it("getComments: vazio em leitura ok devolve []; com linhas devolve as linhas", async () => {
    await expect(lostFoundService.getComments(fakePost.id)).resolves.toEqual({ items: [], truncated: false });
    state.comments = { data: [fakeComment], error: null };
    await expect(lostFoundService.getComments(fakePost.id)).resolves.toEqual({
      items: [fakeComment],
      truncated: false,
    });
  });
});

describe("AchadoPerdidoDetailPage — estado de erro ≠ 404/vazio (onda 303B)", () => {
  const page = readFileSync(
    "src/core/community-lost-found/pages/AchadoPerdidoDetailPage.tsx",
    "utf8",
  );

  it("falha ao carregar a publicação tem tela própria com nova tentativa", () => {
    expect(page).toContain("setLoadError(true)");
    expect(page).toContain(
      "Não foi possível carregar esta publicação.",
    );
    expect(page).toContain("Publicação não encontrada.");
    // Erro é julgado antes do 404: falha nunca cai no "não encontrada".
    expect(page.indexOf("if (loadError)")).toBeLessThan(
      page.indexOf("if (notFound || !post)"),
    );
  });

  it("falha nos comentários tem estado próprio, distinto de vazio", () => {
    expect(page).toContain("setCommentsError(true)");
    expect(page).toContain(
      "Não foi possível carregar os comentários. Tente novamente.",
    );
    expect(page).toContain("Nenhum comentário ainda.");
    expect(page).toContain("!commentsError");
  });
});
