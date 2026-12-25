import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

// Onda 301B — aba vendedores: falha de leitura virava "Nenhum vendedor
// encontrado" (catch -> [] em useVendedores, error nunca lido na pagina).
// 285B fechou o mesmo defeito nos anuncios; faltava esta superficie.

const getSellersWithAds = vi.fn();

vi.mock("@/core/classifieds/services", () => ({
  ClassifiedsService: {
    queries: {
      getSellersWithAds: (...args: unknown[]) => getSellersWithAds(...args),
    },
  },
}));

vi.mock("@/core/location/hooks/useModuleTerritoryFilter", () => ({
  useModuleTerritoryFilter: () => ({ territoryFilter: { scope: "none" } }),
}));

vi.mock("@/core/location/hooks/useTerritoryFilter", () => ({
  territoryFilterKey: () => "none",
}));

import { useVendedores } from "./useVendedores";

function render() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(() => useVendedores({}), { wrapper });
}

const seller = {
  id: "seller-1",
  name: "Maria",
  avatar_url: null,
  territory_name: "Pituba",
  active_ads_count: 2,
  featured_ads: [{ id: "ad-1", title: "Sofa", price: 100, photos: null }],
};

describe("useVendedores erro honesto (onda 301B)", () => {
  // sem mockReset: ele quebra o observer do react-query neste setup

  it("falha de leitura expoe error (nao vira lista vazia silenciosa)", async () => {
    getSellersWithAds.mockImplementation(() => {
      const rejected = Promise.reject(new Error("boom"));
      // evita unhandled rejection do observer; o react-query ve o erro
      rejected.catch(() => {});
      return rejected;
    });
    const { result } = render();
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect((result.current.error as Error).message).toBe("boom");
    expect(typeof result.current.refetch).toBe("function");
  });

  it("vazio legitimo nao e erro e sucesso mapeia vendedores", async () => {
    getSellersWithAds.mockResolvedValueOnce([]);
    const empty = render();
    await waitFor(() => expect(empty.result.current.isLoading).toBe(false));
    expect(empty.result.current.error).toBeNull();
    expect(empty.result.current.vendedores).toEqual([]);

    getSellersWithAds.mockResolvedValueOnce([seller]);
    const ok = render();
    await waitFor(() => expect(ok.result.current.isLoading).toBe(false));
    expect(ok.result.current.error).toBeNull();
    expect(ok.result.current.vendedores).toHaveLength(1);
    expect(ok.result.current.vendedores[0].featured_ads[0].photos).toEqual([]);
  });

  it("fiacao: pagina/section tratam vendedoresError com retry", () => {
    const read = (p: string) => readFileSync(p, "utf8");
    const hook = read("src/modules/classifieds/hooks/useVendedores.ts");
    expect(hook).not.toContain("} catch");
    const pageHook = read(
      "src/modules/classifieds/hooks/useClassificadosPage.ts",
    );
    expect(pageHook).toContain("error: vendedoresError");
    expect(pageHook).toContain("refetchVendedores,");
    const page = read("src/modules/classifieds/pages/ClassificadosPage.tsx");
    expect(page).toContain("vendedoresError={vendedoresError}");
    expect(page).toContain(
      "onRetryVendedores={() => void refetchVendedores()}",
    );
    const section = read(
      "src/modules/classifieds/sections/ClassifiedsListagemSection.tsx",
    );
    expect(section).toContain("vendedoresError ? (");
    expect(section).toContain("Não foi possível carregar os vendedores");
    expect(section).toContain("Tentar novamente");
    // vazio real continua no SellersGrid, fora do ramo de erro
    const grid = read(
      "src/modules/classifieds/components/grids/SellersGrid.tsx",
    );
    expect(grid).toContain("Nenhum vendedor encontrado");
  });
});
