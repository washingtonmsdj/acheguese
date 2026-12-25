import { readFileSync } from "node:fs";
import { join } from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 308B — busca de Achados & Perdidos no servidor.
//
// A página filtrava no cliente só os itens já carregados (primeira
// página de 20 + o que o scroll tivesse trazido): um item publicado
// além da página carregada nunca aparecia na busca, e o vazio afirmava
// que nada correspondia. A busca passa a ser filtro da consulta
// paginada (mesmo padrão do Q&A: buildSafeOrILikeFilter + cursor),
// então o termo vale para todo o território, não só para a página.

const orCalls: string[] = [];
let fromCalls = 0;

const row = {
  id: "11111111-1111-4111-8111-111111111111",
  autor_id: "p1",
  tipo: "perdido",
  titulo: "Carteira marrom",
  descricao: "Carteira de couro com documentos",
  categoria: "documentos",
  resolvido: false,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      fromCalls += 1;
      const builder: Record<string, unknown> = {};
      for (const method of ["select", "order", "limit", "eq", "in"]) {
        builder[method] = () => builder;
      }
      builder.or = (filters: string) => {
        orCalls.push(filters);
        return builder;
      };
      builder.then = (
        onFulfilled: (value: { data: unknown[]; error: null }) => unknown,
      ) => Promise.resolve({ data: [row], error: null }).then(onFulfilled);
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

describe("onda308 — busca de achados na consulta paginada", () => {
  beforeEach(() => {
    orCalls.length = 0;
    fromCalls = 0;
  });

  it("termo vira filtro ILIKE de título/descrição/local na consulta", async () => {
    const page = await lostFoundService.getPostsPage(
      { search: "carteira" },
      null,
      20,
    );

    expect(page.items).toHaveLength(1);
    expect(orCalls).toHaveLength(1);
    expect(orCalls[0]).toContain("titulo.ilike.%carteira%");
    expect(orCalls[0]).toContain("descricao.ilike.%carteira%");
    expect(orCalls[0]).toContain("local_perdido.ilike.%carteira%");
  });

  it("busca e cursor coexistem: os dois filtros .or são aplicados", async () => {
    await lostFoundService.getPostsPage(
      { search: "carteira" },
      { createdAt: "2026-01-02T00:00:00Z", id: row.id },
      20,
    );

    expect(orCalls).toHaveLength(2);
    expect(orCalls.some((f) => f.includes("titulo.ilike."))).toBe(true);
    expect(orCalls.some((f) => f.includes("created_at.lt."))).toBe(true);
  });

  it("termo só de curingas não vira 'sem filtro': página vazia sem consultar", async () => {
    const page = await lostFoundService.getPostsPage(
      { search: "%%%" },
      null,
      20,
    );

    expect(page).toEqual({ items: [], nextCursor: null });
    expect(fromCalls).toBe(0);
  });

  it("sem termo, nenhum filtro ILIKE é aplicado", async () => {
    await lostFoundService.getPostsPage({}, null, 20);

    expect(orCalls).toEqual([]);
  });

  it("página passa o termo (com debounce) à consulta e não filtra no cliente", () => {
    const page = readFileSync(
      join(
        process.cwd(),
        "src/core/community-lost-found/pages/AchadosPerdidosPage.tsx",
      ),
      "utf8",
    );

    expect(page).toContain("search: debouncedSearch");
    expect(page).not.toContain("items.filter(");
  });
});
