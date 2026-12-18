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

import { getProducts, getProductsPage } from "../business.queries";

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

const BUSINESS_ID = "11111111-1111-4111-8111-111111111111";

function productRow(id: string) {
  return {
    id,
    profile_id: BUSINESS_ID,
    nome: `Produto ${id}`,
    descricao: null,
    preco: 10,
    preco_promocional: null,
    imagem: null,
    categoria: "geral",
    estoque: 0,
    ativo: true,
    destaque: false,
    promocao: false,
    created_at: "2026-12-01T00:00:00Z",
  };
}

describe("catálogo público — leitura ativa, exaustiva e com ordem total (onda292a)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("getProducts filtra ativo no servidor, não no cliente após o teto", async () => {
    const query = createQuery([{ data: [productRow("p1")], error: null }]);
    mocks.from.mockReturnValue(query);

    const products = await getProducts(BUSINESS_ID);

    expect(products.map((product) => product.id)).toEqual(["p1"]);
    expect(query.eq).toHaveBeenCalledWith("profile_id", BUSINESS_ID);
    expect(query.eq).toHaveBeenCalledWith("ativo", true);
  });

  it("getProducts lê além do teto de 1000 em faixas, sem truncar calado", async () => {
    const firstPage = Array.from({ length: 500 }, (_, index) =>
      productRow(`p${index}`),
    );
    const secondPage = Array.from({ length: 500 }, (_, index) =>
      productRow(`p${500 + index}`),
    );
    const tail = [productRow("p1000")];
    const query = createQuery([
      { data: firstPage, error: null },
      { data: secondPage, error: null },
      { data: tail, error: null },
    ]);
    mocks.from.mockReturnValue(query);

    const products = await getProducts(BUSINESS_ID);

    expect(products).toHaveLength(1001);
    expect(products.at(-1)?.id).toBe("p1000");
    expect(query.range.mock.calls).toEqual([
      [0, 499],
      [500, 999],
      [1000, 1499],
    ]);
  });

  it("getProducts tem ordem total: created_at desempata por id", async () => {
    const query = createQuery([{ data: [], error: null }]);
    mocks.from.mockReturnValue(query);

    await getProducts(BUSINESS_ID);

    expect(query.order.mock.calls).toEqual([
      ["created_at", { ascending: false }],
      ["id", { ascending: true }],
    ]);
  });

  it("getProducts propaga erro de faixa posterior, não devolve parcial como completo", async () => {
    const firstPage = Array.from({ length: 500 }, (_, index) =>
      productRow(`p${index}`),
    );
    const query = createQuery([
      { data: firstPage, error: null },
      { data: null, error: new Error("PostgREST indisponível") },
    ]);
    mocks.from.mockReturnValue(query);

    await expect(getProducts(BUSINESS_ID)).rejects.toThrow(
      "PostgREST indisponível",
    );
  });

  it("getProductsPage desempata destaque/categoria/nome por id (sem duplicar/pular entre páginas)", async () => {
    const query = createQuery([{ data: [productRow("p1")], error: null }]);
    mocks.from.mockReturnValue(query);

    await getProductsPage(BUSINESS_ID, 1, 20);

    expect(query.order.mock.calls).toEqual([
      ["destaque", { ascending: false }],
      ["categoria", { ascending: true }],
      ["nome", { ascending: true }],
      ["id", { ascending: true }],
    ]);
    expect(query.range).toHaveBeenCalledWith(20, 39);
  });
});
