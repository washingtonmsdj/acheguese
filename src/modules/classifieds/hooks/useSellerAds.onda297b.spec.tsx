import { describe, expect, it, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const getClassifiedsBySeller = vi.fn();

vi.mock("@/core/classifieds/services", () => ({
  // Mapper SSOT (295B) entra no hook; mock preserva o id mapeado.
  mapToClassificadoList: (rows: Array<{ id: string }>) =>
    rows.map((row) => ({ ...row })),
  ClassifiedsService: {
    queries: {
      getClassifiedsBySeller: (...args: unknown[]) =>
        getClassifiedsBySeller(...args),
    },
  },
}));

import { useSellerAds } from "./useSellerAds";

function ad(id: string) {
  return {
    id,
    public_id: `pub-${id}`,
    slug: `slug-${id}`,
    title: `Anúncio ${id}`,
    description: "desc",
    price: 100,
    category: "moveis",
    photos: [],
    is_active: true,
    status: "active",
    territory: { name: "Pituba", geographic_path: "/ba/salvador/pituba" },
    created_at: "2026-12-01T00:00:00.000Z",
    category_slug: "moveis",
    subcategory_slug: null,
    seller_id: "seller-1",
    seller_name: "Vendedor",
    seller_avatar: null,
  };
}

function wrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
  };
}

describe("useSellerAds excludeId (onda 297B)", () => {
  beforeEach(() => {
    getClassifiedsBySeller.mockReset();
    getClassifiedsBySeller.mockResolvedValue([ad("a"), ad("b"), ad("c")]);
  });

  it("trocar o anúncio excluído não serve a exclusão anterior do cache", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const { result, rerender } = renderHook(
      ({ excludeId }: { excludeId: string }) =>
        useSellerAds("seller-1", excludeId),
      { wrapper: wrapper(client), initialProps: { excludeId: "a" } },
    );

    await waitFor(() =>
      expect(result.current.sellerAds.map((item) => item.id)).toEqual([
        "b",
        "c",
      ]),
    );

    // Navegar do detalhe A para o detalhe B (mesmo vendedor): B sai da
    // lista "Mais de ..." e A volta — sem nova busca.
    rerender({ excludeId: "b" });
    expect(result.current.sellerAds.map((item) => item.id)).toEqual([
      "a",
      "c",
    ]);
    expect(getClassifiedsBySeller).toHaveBeenCalledTimes(1);
  });

  it("sem excludeId devolve todos os anúncios do vendedor", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const { result } = renderHook(() => useSellerAds("seller-1"), {
      wrapper: wrapper(client),
    });

    await waitFor(() =>
      expect(result.current.sellerAds.map((item) => item.id)).toEqual([
        "a",
        "b",
        "c",
      ]),
    );
  });
});
