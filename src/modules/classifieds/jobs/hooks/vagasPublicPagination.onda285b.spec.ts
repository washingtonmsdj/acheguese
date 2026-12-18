/**
 * Onda 285B — listagem de vagas: truncamento sinalizado, sem hasMore eterno.
 *
 * Antes: useVagasPublic derivava total/hasMore/page da primeira
 * página. Com total=35 e pageSize=20, após carregar a 2ª página o
 * hasMore seguia true (botão "Ver mais" para sempre, clique morto) e
 * nada dizia que a lista estava parcial. Erro ao buscar a página
 * seguinte também derrubava a lista já carregada para a tela de erro
 * cheia, como se nenhuma vaga tivesse carregado.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { deriveVagasPagination } from "./vagasPublicPagination";
import type { Vaga, VagasPaginatedResult } from "../types/vagas.types";

function page(count: number, total: number, pageNumber: number): VagasPaginatedResult {
  return {
    vagas: Array.from({ length: count }, () => ({}) as Vaga),
    total,
    page: pageNumber,
    hasMore: pageNumber * count < total && count > 0 ? (pageNumber - 1) * 20 + count < total : false,
  };
}

describe("deriveVagasPagination (onda 285B)", () => {
  it("sem páginas: nada carregado, sem truncamento inventado", () => {
    expect(deriveVagasPagination(undefined)).toEqual({
      total: 0, page: 1, hasMore: false, loadedCount: 0, isTruncated: false,
    });
    expect(deriveVagasPagination([]).isTruncated).toBe(false);
  });

  it("primeira página parcial sinaliza truncamento (20 de 35)", () => {
    const state = deriveVagasPagination([page(20, 35, 1)]);
    expect(state).toMatchObject({ total: 35, page: 1, hasMore: true, loadedCount: 20, isTruncated: true });
  });

  it("última página encerra: hasMore false mesmo com a primeira dizendo true", () => {
    const state = deriveVagasPagination([page(20, 35, 1), page(15, 35, 2)]);
    expect(state).toMatchObject({ total: 35, page: 2, hasMore: false, loadedCount: 35, isTruncated: false });
  });

  it("total vem da página mais recente, não da primeira", () => {
    const state = deriveVagasPagination([page(20, 35, 1), page(15, 38, 2)]);
    expect(state.total).toBe(38);
    expect(state.isTruncated).toBe(true);
  });

  it("total que encolhe abaixo do carregado não vira '40 de 35'", () => {
    const state = deriveVagasPagination([page(20, 40, 1), page(20, 35, 2)]);
    expect(state.total).toBe(40);
    expect(state.loadedCount).toBe(40);
  });

  it("lista completa numa página só não é truncada", () => {
    const state = deriveVagasPagination([page(7, 7, 1)]);
    expect(state).toMatchObject({ hasMore: false, isTruncated: false, loadedCount: 7 });
  });
});

describe("superfícies da listagem (onda 285B)", () => {
  const hook = readFileSync("src/modules/classifieds/jobs/hooks/useVagasPublic.ts", "utf8");
  const section = readFileSync("src/modules/classifieds/jobs/sections/VagasListagemSection.tsx", "utf8");
  const pageSource = readFileSync("src/modules/classifieds/jobs/pages/VagasPublicPage.tsx", "utf8");

  it("hook deriva paginação das páginas carregadas, não da primeira", () => {
    expect(hook).toContain("deriveVagasPagination(data?.pages)");
    expect(hook).not.toContain("data?.pages[0]");
  });

  it("erro de página seguinte não apaga a lista: isError cheio só sem dados", () => {
    expect(hook).toContain("isFetchNextPageError");
    expect(hook).toContain("isError: isError && !data");
  });

  it("seção sinaliza parcialidade e oferece retry da página seguinte", () => {
    expect(section).toContain("Mostrando {vagas.length} de {total} vagas");
    expect(section).toContain("isFetchNextPageError");
    expect(section).toContain("Tentar novamente");
  });

  it("página repassa o erro de paginação para a seção", () => {
    expect(pageSource).toContain("isFetchNextPageError={isFetchNextPageError}");
  });
});
