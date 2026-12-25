import { describe, expect, it } from "vitest";

import { resolveLostFoundEmptyState } from "./lostFoundEmptyState";

// Onda 325B — Comunidade-2: vazio filtrado (tipo/categoria) de Achados &
// Perdidos não afirma "nenhum item publicado ainda".
describe("resolveLostFoundEmptyState (onda 325B)", () => {
  it("sem filtro de tipo/categoria devolve null (vazio geral da página)", () => {
    expect(
      resolveLostFoundEmptyState({ tipo: "todos", categoria: "todos" }),
    ).toBeNull();
    expect(
      resolveLostFoundEmptyState({
        tipo: "todos",
        categoria: "todos",
        search: "chave",
      }),
    ).toBeNull();
  });

  it("só tipo nomeia o tipo e permite limpar", () => {
    expect(
      resolveLostFoundEmptyState({ tipo: "perdido", categoria: "todos" }),
    ).toEqual({
      message: "Nenhum item perdido nesta comunidade.",
      canClearFilters: true,
    });
    expect(
      resolveLostFoundEmptyState({ tipo: "achado", categoria: "todos" })
        ?.message,
    ).toBe("Nenhum item encontrado nesta comunidade.");
  });

  it("só categoria nomeia o label SSOT da categoria", () => {
    expect(
      resolveLostFoundEmptyState({ tipo: "todos", categoria: "celular" })
        ?.message,
    ).toBe('Nenhum item na categoria "Celular" nesta comunidade.');
  });

  it("tipo + categoria + busca compõem sem afirmar vazio geral", () => {
    const state = resolveLostFoundEmptyState({
      tipo: "perdido",
      categoria: "documentos",
      search: "  rg ",
    });
    expect(state?.message).toBe(
      'Nenhum item perdido na categoria "Documentos" nesta comunidade corresponde à busca.',
    );
    expect(state?.canClearFilters).toBe(true);
  });

  it("busca só de espaços não vira 'corresponde à busca'", () => {
    expect(
      resolveLostFoundEmptyState({
        tipo: "perdido",
        categoria: "todos",
        search: "   ",
      })?.message,
    ).toBe("Nenhum item perdido nesta comunidade.");
  });
});
