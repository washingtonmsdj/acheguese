import { beforeEach, describe, expect, it, vi } from "vitest";

const database = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase", () => ({ supabase: database }));

import { businessCatalogService } from "./businessCatalogService";

function query(result: { data: unknown; error: unknown }) {
  const chain = {
    select: vi.fn(),
    eq: vi.fn(),
    order: vi.fn(),
    range: vi.fn(),
    then: (resolve: (value: typeof result) => unknown) =>
      Promise.resolve(result).then(resolve),
  };
  chain.select.mockReturnValue(chain);
  chain.eq.mockReturnValue(chain);
  chain.order.mockReturnValue(chain);
  chain.range.mockReturnValue(chain);
  return chain;
}

beforeEach(() => database.from.mockReset());

describe("businessCatalogService.list — estado de vitrine (onda334a)", () => {
  it("produto expõe destaque/promoção/preço promocional gravados; serviço, nenhum", async () => {
    const products = query({
      data: [
        {
          id: "p",
          nome: "Bolo",
          preco: 25,
          preco_promocional: 19.9,
          destaque: true,
          promocao: true,
          ativo: true,
          created_at: "2026-01-01",
        },
        {
          id: "p2",
          nome: "Suco",
          preco: 10,
          preco_promocional: null,
          destaque: null,
          promocao: null,
          ativo: true,
          created_at: "2026-01-01",
        },
      ],
      error: null,
    });
    const services = query({
      data: [
        {
          id: "s",
          name: "Aula",
          price: 0,
          is_active: true,
          created_at: "2026-01-01",
        },
      ],
      error: null,
    });
    database.from.mockReturnValueOnce(products).mockReturnValueOnce(services);

    const result = await businessCatalogService.list("owner");

    expect(result[0]).toMatchObject({
      featured: true,
      promotion: true,
      promotionalPrice: 19.9,
    });
    expect(result[1]).toMatchObject({
      featured: false,
      promotion: false,
      promotionalPrice: null,
    });
    expect(result[2]).toMatchObject({
      kind: "service",
      featured: false,
      promotion: false,
      promotionalPrice: null,
    });
  });
});
