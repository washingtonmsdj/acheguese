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

const BUSINESS_ID = "11111111-1111-4111-8111-111111111111";

type Result = { data: unknown; error: Error | null };

function mockResult(result: Result) {
  const query = {
    select: vi.fn(),
    eq: vi.fn(),
    order: vi.fn(),
    range: vi.fn(),
    then: (
      resolve: (value: Result) => unknown,
      reject?: (error: unknown) => unknown,
    ) => Promise.resolve(result).then(resolve, reject),
  };
  for (const key of ["select", "eq", "order", "range"] as const) {
    query[key].mockReturnValue(query);
  }
  mocks.from.mockReturnValue(query);
}

const productRow = {
  id: "p1",
  profile_id: BUSINESS_ID,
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

describe("catálogo público — payload sem lista (onda319a)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("getProducts: data nulo sem erro é erro, nunca catálogo vazio", async () => {
    mockResult({ data: null, error: null });
    await expect(getProducts(BUSINESS_ID)).rejects.toThrow(
      "Não foi possível carregar o catálogo",
    );
  });

  it("getProducts: payload que não é lista é erro, não vazio", async () => {
    mockResult({ data: { id: "p1" }, error: null });
    await expect(getProducts(BUSINESS_ID)).rejects.toThrow(
      "Não foi possível carregar o catálogo",
    );
  });

  it("getProductsPage: data nulo sem erro é erro, nunca página vazia", async () => {
    mockResult({ data: null, error: null });
    await expect(getProductsPage(BUSINESS_ID, 0, 20)).rejects.toThrow(
      "Não foi possível carregar o catálogo",
    );
  });

  it("getProductsPage: payload que não é lista é erro, não vazio", async () => {
    mockResult({ data: "p1", error: null });
    await expect(getProductsPage(BUSINESS_ID, 0, 20)).rejects.toThrow(
      "Não foi possível carregar o catálogo",
    );
  });

  it("lista vazia provada continua vazia nas duas leituras", async () => {
    mockResult({ data: [], error: null });
    await expect(getProducts(BUSINESS_ID)).resolves.toEqual([]);
    mockResult({ data: [], error: null });
    await expect(getProductsPage(BUSINESS_ID, 0, 20)).resolves.toEqual([]);
  });

  it("lista com itens continua mapeada nas duas leituras", async () => {
    mockResult({ data: [productRow], error: null });
    const products = await getProducts(BUSINESS_ID);
    expect(products.map((p) => p.name)).toEqual(["Bolo de cenoura"]);
    mockResult({ data: [productRow], error: null });
    const page = await getProductsPage(BUSINESS_ID, 0, 20);
    expect(page.map((p) => p.name)).toEqual(["Bolo de cenoura"]);
  });
});
