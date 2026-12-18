import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ from: vi.fn() }));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.from },
}));
vi.mock("@/core/location", () => ({
  LocationHierarchyReadService: { getDescendantIds: vi.fn() },
}));
vi.mock("@/core/location/utils", () => ({
  applyTerritoryFilter: vi.fn(),
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getProfilesByIds: vi.fn() },
}));
vi.mock("@/core/contact", () => ({ EntityContactService: {} }));
vi.mock("@/shared/utils/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn() },
}));

import { getProductCategories, getProductsPage } from "../business.queries";

type Result = { data: unknown[] | null; error: Error | null };

function createQuery(results: Result[]) {
  const queue = [...results];
  const query = {
    select: vi.fn(),
    eq: vi.fn(),
    ilike: vi.fn(),
    or: vi.fn(),
    order: vi.fn(),
    range: vi.fn(),
    then: (
      resolve: (value: Result) => unknown,
      reject?: (error: unknown) => unknown,
    ) =>
      Promise.resolve(queue.shift() ?? { data: [], error: null }).then(
        resolve,
        reject,
      ),
  };
  for (const key of ["select", "eq", "ilike", "or", "order", "range"] as const) {
    query[key].mockReturnValue(query);
  }
  return query;
}

const productRow = {
  id: "p1",
  profile_id: "11111111-1111-4111-8111-111111111111",
  nome: "Bolo de cenoura",
  descricao: "Com cobertura",
  preco: 25,
  preco_promocional: null,
  imagem: null,
  categoria: "doces",
  estoque: 0,
  ativo: true,
  destaque: false,
  promocao: false,
  created_at: "2026-12-01T00:00:00Z",
};

describe("catálogo público — busca/categoria no servidor (onda289a)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("busca multi-palavra vira or() por termo antes da paginação", async () => {
    const query = createQuery([{ data: [productRow], error: null }]);
    mocks.from.mockReturnValue(query);

    const products = await getProductsPage("11111111-1111-4111-8111-111111111111", 0, 20, {
      search: "bolo cenoura",
    });

    expect(products.map((product) => product.name)).toEqual([
      "Bolo de cenoura",
    ]);
    expect(query.or).toHaveBeenCalledWith(
      "nome.ilike.%bolo%,descricao.ilike.%bolo%,categoria.ilike.%bolo%",
    );
    expect(query.or).toHaveBeenCalledWith(
      "nome.ilike.%cenoura%,descricao.ilike.%cenoura%,categoria.ilike.%cenoura%",
    );
    expect(query.range).toHaveBeenCalledWith(0, 19);
  });

  it("termo com sintaxe PostgREST é sanitizado, não quebra o or()", async () => {
    const query = createQuery([{ data: [], error: null }]);
    mocks.from.mockReturnValue(query);

    await getProductsPage("11111111-1111-4111-8111-111111111111", 0, 20, { search: "bolo),ativo.eq.false" });

    const orArg = String(query.or.mock.calls[0]?.[0] ?? "");
    // Termo inerte dentro do padrão: só as 3 cláusulas esperadas,
    // nenhum separador injetado vira filtro novo.
    expect(orArg).not.toContain(")");
    expect(orArg.split(",")).toHaveLength(3);
    expect(orArg).toContain("%boloativo.eq.false%");
  });

  it("categoria filtra no servidor; 'geral' cobre sem categoria", async () => {
    const byCategory = createQuery([{ data: [], error: null }]);
    mocks.from.mockReturnValue(byCategory);
    await getProductsPage("11111111-1111-4111-8111-111111111111", 1, 20, { category: "Doces" });
    expect(byCategory.ilike).toHaveBeenCalledWith("categoria", "Doces");
    expect(byCategory.range).toHaveBeenCalledWith(20, 39);

    const geral = createQuery([{ data: [], error: null }]);
    mocks.from.mockReturnValue(geral);
    await getProductsPage("11111111-1111-4111-8111-111111111111", 0, 20, { category: "geral" });
    expect(geral.or).toHaveBeenCalledWith(
      "categoria.is.null,categoria.ilike.geral",
    );
  });

  it("sem filtro, nenhuma cláusula extra é aplicada", async () => {
    const query = createQuery([{ data: [], error: null }]);
    mocks.from.mockReturnValue(query);

    await getProductsPage("11111111-1111-4111-8111-111111111111", 0, 20);

    expect(query.or).not.toHaveBeenCalled();
    expect(query.ilike).not.toHaveBeenCalled();
  });

  it("categorias vêm de leitura exaustiva, distintas, null vira 'geral'", async () => {
    const firstPage = Array.from({ length: 500 }, (_, index) => ({
      categoria: index % 2 === 0 ? "doces" : null,
    }));
    const query = createQuery([
      { data: firstPage, error: null },
      { data: [{ categoria: "bebidas" }, { categoria: " doces " }], error: null },
    ]);
    mocks.from.mockReturnValue(query);

    await expect(getProductCategories("11111111-1111-4111-8111-111111111111")).resolves.toEqual([
      "bebidas",
      "doces",
      "geral",
    ]);
    expect(query.range).toHaveBeenCalledWith(0, 499);
    expect(query.range).toHaveBeenCalledWith(500, 999);
    expect(query.eq).toHaveBeenCalledWith("ativo", true);
  });

  it("erro ao ler categorias propaga, não vira lista vazia", async () => {
    const query = createQuery([
      { data: null, error: new Error("PostgREST indisponível") },
    ]);
    mocks.from.mockReturnValue(query);

    await expect(getProductCategories("11111111-1111-4111-8111-111111111111")).rejects.toThrow(
      /categorias de produtos/,
    );
  });
});
