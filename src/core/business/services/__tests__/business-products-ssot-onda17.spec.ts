import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ from: vi.fn() }));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.from },
}));
vi.mock("@/core/location", () => ({
  LocationHierarchyReadService: { getDescendantIds: vi.fn() },
}));
vi.mock("@/core/location/utils", () => ({ applyTerritoryFilter: vi.fn() }));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getProfilesByIds: vi.fn().mockResolvedValue([]) },
}));
vi.mock("@/core/contact", () => ({ EntityContactService: {} }));
vi.mock("@/shared/utils/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn() },
}));

import { businessCatalogService } from "../businessCatalogService";
import { getProducts, getProductsPage, toPublicProduct } from "../business.queries";

const PROFILE_ID = "00000000-0000-4000-8000-000000000001";

function createQuery(result: { data: unknown; error: Error | null }) {
  const query = {
    select: vi.fn(),
    in: vi.fn(),
    eq: vi.fn(),
    neq: vi.fn(),
    ilike: vi.fn(),
    order: vi.fn(),
    range: vi.fn(),
    limit: vi.fn(),
    maybeSingle: vi.fn(),
    then: (
      resolve: (value: typeof result) => unknown,
      reject?: (error: unknown) => unknown,
    ) => Promise.resolve(result).then(resolve, reject),
  };
  for (const method of [
    query.select,
    query.in,
    query.eq,
    query.neq,
    query.ilike,
    query.order,
    query.range,
    query.limit,
  ]) {
    method.mockReturnValue(query);
  }
  query.maybeSingle.mockResolvedValue(result);
  return query;
}

function productRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "p1",
    profile_id: PROFILE_ID,
    nome: "Livro",
    descricao: null,
    preco: null,
    preco_promocional: 39.9,
    imagem: null,
    categoria: "livros",
    estoque: 3,
    ativo: false,
    destaque: true,
    promocao: true,
    created_at: "2026-01-01",
    ...overrides,
  };
}

beforeEach(() => {
  mocks.from.mockReset();
});

describe("fonte tipada unica produtos (onda 17)", () => {
  it("listProducts traduz destaque/promocao/promo/estoque, escopa profile e ordena recentes", async () => {
    const products = createQuery({ data: [productRow()], error: null });
    mocks.from.mockReturnValueOnce(products);

    const result = await businessCatalogService.listProducts(PROFILE_ID);

    expect(mocks.from).toHaveBeenCalledWith("business_products");
    expect(products.eq).toHaveBeenCalledWith("profile_id", PROFILE_ID);
    expect(products.order).toHaveBeenCalledWith("created_at", {
      ascending: false,
    });
    // Inativo e preco ausente preservados (quem exibe decide; null != 0).
    expect(result).toEqual([
      expect.objectContaining({
        id: "p1",
        kind: "product",
        price: null,
        promotionalPrice: 39.9,
        stock: 3,
        active: false,
        featured: true,
        promotion: true,
        duration: null,
      }),
    ]);
  });

  it("getProducts projeta o contrato publico sem perder destaque/promocao", async () => {
    mocks.from.mockReturnValueOnce(
      createQuery({ data: [productRow()], error: null }),
    );

    await expect(getProducts(PROFILE_ID)).resolves.toEqual([
      expect.objectContaining({
        id: "p1",
        profile_id: PROFILE_ID,
        name: "Livro",
        price: null,
        promotional_price: 39.9,
        stock: 3,
        active: false,
        featured: true,
        promotion: true,
      }),
    ]);

    // Vazio genuino continua [].
    mocks.from.mockReturnValueOnce(createQuery({ data: [], error: null }));
    await expect(getProducts(PROFILE_ID)).resolves.toEqual([]);
  });

  it("getProducts propaga erro (erro != vazio) e valida id antes da query", async () => {
    mocks.from.mockReturnValueOnce(
      createQuery({ data: null, error: new Error("products unavailable") }),
    );
    await expect(getProducts(PROFILE_ID)).rejects.toThrow(
      "Erro ao buscar produtos: products unavailable",
    );

    await expect(getProducts("")).rejects.toThrow("ID de empresa inválido");
    expect(mocks.from).toHaveBeenCalledTimes(1);
  });

  it("getProductsPage filtra ativo, ordena vitrine e pagina na fonte unica", async () => {
    const page = createQuery({
      data: [productRow({ ativo: true })],
      error: null,
    });
    mocks.from.mockReturnValueOnce(page);

    const result = await getProductsPage(PROFILE_ID, 1, 20);

    expect(mocks.from).toHaveBeenCalledWith("business_products");
    expect(page.eq).toHaveBeenCalledWith("profile_id", PROFILE_ID);
    expect(page.eq).toHaveBeenCalledWith("ativo", true);
    expect(page.order).toHaveBeenNthCalledWith(1, "destaque", {
      ascending: false,
    });
    expect(page.order).toHaveBeenNthCalledWith(2, "categoria", {
      ascending: true,
    });
    expect(page.order).toHaveBeenNthCalledWith(3, "nome", {
      ascending: true,
    });
    expect(page.range).toHaveBeenCalledWith(20, 39);
    expect(result[0]).toMatchObject({ featured: true, promotion: true });
  });

  it("getProductsPage valida pagina/tamanho e propaga erro", async () => {
    await expect(getProductsPage(PROFILE_ID, -1, 20)).rejects.toThrow(
      "Número de página inválido",
    );
    await expect(getProductsPage(PROFILE_ID, 0, 0)).rejects.toThrow(
      "Tamanho de página inválido",
    );
    expect(mocks.from).not.toHaveBeenCalled();

    mocks.from.mockReturnValueOnce(
      createQuery({ data: null, error: new Error("page unavailable") }),
    );
    await expect(getProductsPage(PROFILE_ID, 0, 20)).rejects.toThrow(
      "Erro ao buscar página de produtos: page unavailable",
    );
  });

  it("toPublicProduct: promo 0 provada preservada, estoque ausente vira undefined", () => {
    const product = toPublicProduct(
      {
        id: "p2",
        kind: "product",
        name: "Caneca",
        description: "",
        price: 25,
        active: true,
        category: "",
        image: null,
        duration: null,
        promotionalPrice: 0,
        stock: null,
        featured: false,
        promotion: false,
        createdAt: "2026-01-02",
      },
      PROFILE_ID,
    );
    expect(product.promotional_price).toBe(0);
    expect(product.stock).toBeUndefined();
    expect(product.price).toBe(25);
  });
});
