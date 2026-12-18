import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Onda 285B — erro nao e vazio/nao-encontrado no cliente de
// classificados (proximo item apos 279 busca/vendedor, 280 denuncia/
// comentarios, 281 relacionados, 282 paginacao de relacionados):
// - detalhe principal fundia `error || !classificado` em "Anuncio nao
//   encontrado" (getClassifiedById reserva null p/ PGRST116 e lanca o
//   resto), sem retry;
// - listagem principal descartava o error de useClassificados e a
//   falha caia no AdsGrid como "Nenhum anuncio encontrado";
// - editar fundia `error || !data` sem retry nem nao-encontrado.
// Acoes (favoritar/denunciar/contato/status) ja so confirmam sucesso
// apos ack: toggleFavorite/createReport aguardam o service e as
// mutacoes de status usam .single() (0 linhas = erro).

const read = (path: string) => readFileSync(path, "utf8");

describe("classificados erro honesto (onda 285B)", () => {
  it("detalhe distingue erro (retry) de nao-encontrado", () => {
    const detail = read("src/modules/classifieds/pages/ClassificadoDetailPage.tsx");
    expect(detail).not.toContain("if (error || !classificado)");
    expect(detail).toContain("if (error && !classificado)");
    expect(detail).toContain("Não foi possível carregar o anúncio");
    expect(detail).toContain("onClick={() => void refetch()}");
    // nao-encontrado real continua existindo
    expect(detail).toContain("Anúncio não encontrado");
    expect(detail).toContain("não existe ou foi removido");
  });

  it("listagem principal expoe e trata o erro dos anuncios", () => {
    const hook = read("src/modules/classifieds/hooks/useClassificadosPage.ts");
    expect(hook).toContain("error: anunciosError");
    expect(hook).toContain("refetch: refetchAnuncios");
    expect(hook).toContain("anunciosError,");
    expect(hook).toContain("refetchAnuncios,");

    const page = read("src/modules/classifieds/pages/ClassificadosPage.tsx");
    expect(page).toContain("anunciosError={anunciosError}");
    expect(page).toContain("onRetryAnuncios={() => void refetchAnuncios()}");
    // secoes derivadas nao afirmam colecao vazia em erro
    expect(page).toContain("!isLoading && !anunciosError && viewMode");

    const section = read(
      "src/modules/classifieds/sections/ClassifiedsListagemSection.tsx",
    );
    expect(section).toContain("anunciosError ? (");
    expect(section).toContain("Não foi possível carregar os anúncios");
    expect(section).toContain("Tentar novamente");
    // vazio real continua no AdsGrid, fora do ramo de erro
    const grid = read("src/modules/classifieds/components/grids/AdsGrid.tsx");
    expect(grid).toContain("Nenhum anúncio encontrado");
  });

  it("editar distingue erro (retry) de nao-encontrado", () => {
    const edit = read("src/modules/classifieds/pages/EditarClassificadoPage.tsx");
    expect(edit).not.toContain("if (error || !data)");
    expect(edit).toContain("if (error && !data)");
    expect(edit).toContain("onClick={() => void refetch()}");
    expect(edit).toContain("Anúncio não encontrado");
  });
});
