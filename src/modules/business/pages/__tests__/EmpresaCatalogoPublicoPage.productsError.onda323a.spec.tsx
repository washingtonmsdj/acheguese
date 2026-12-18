import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, configure, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getBusinessById: vi.fn(),
  getProductsPage: vi.fn(),
}));

vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return {
    ...actual,
    useParams: () => ({ id: "biz-1" }),
    useNavigate: () => vi.fn(),
    useSearchParams: () => [new URLSearchParams(), vi.fn()],
  };
});

vi.mock("@/core/business", () => ({
  BusinessService: {
    getBusinessById: mocks.getBusinessById,
    getProductsPage: mocks.getProductsPage,
  },
}));

vi.mock("@/core/business/hooks/useBusinessNavigation", () => ({
  useBusinessNavigation: () => ({ navigateToBusiness: vi.fn() }),
}));

vi.mock("@/core/business/hooks/useBusinessUrls", () => ({
  useBusinessUrls: () => ({ list: "/empresas" }),
}));

import EmpresaCatalogoPublicoPage from "../EmpresaCatalogoPublicoPage";

configure({ asyncUtilTimeout: 5000 });

const business = {
  id: "biz-1",
  name: "Loja Central",
  category: "varejo",
  status: "active",
  logo_url: null,
  banner_url: null,
  description: "Loja do bairro",
  slug: "loja-central",
  is_premium: false,
  location: { name: "Pituba" },
};

function product(overrides: Record<string, unknown>) {
  return {
    id: "p1",
    name: "Item",
    description: null,
    price: null,
    image_url: null,
    category: "geral",
    active: true,
    featured: false,
    promotion: false,
    ...overrides,
  };
}

function renderCatalog() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <EmpresaCatalogoPublicoPage />
    </QueryClientProvider>,
  );
}

let observerCallback: ((entries: { isIntersecting: boolean }[]) => void) | null =
  null;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getBusinessById.mockReset();
  mocks.getProductsPage.mockReset();
  observerCallback = null;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(cb: (entries: { isIntersecting: boolean }[]) => void) {
        observerCallback = cb;
      }
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
  mocks.getBusinessById.mockResolvedValue(business);
});

describe("catálogo público — erro de leitura não é catálogo vazio (onda323a)", () => {
  it("falha na primeira página mostra erro com retry, nunca 'nenhum item'; retry recupera", async () => {
    mocks.getProductsPage
      .mockRejectedValueOnce(new Error("rede caiu"))
      .mockResolvedValueOnce([product({ id: "p1", name: "Bolo de cenoura" })]);

    renderCatalog();

    expect(
      await screen.findByText(/Não foi possível carregar o catálogo/),
    ).toBeTruthy();
    expect(screen.queryByText(/Nenhum item encontrado/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Tentar novamente/ }));

    expect(await screen.findByText("Bolo de cenoura")).toBeTruthy();
    expect(screen.queryByText(/Não foi possível carregar/)).toBeNull();
  });

  it("catálogo vazio provado continua 'nenhum item', sem erro nem retry", async () => {
    mocks.getProductsPage.mockResolvedValue([]);

    renderCatalog();

    expect(await screen.findByText(/Nenhum item encontrado/)).toBeTruthy();
    expect(screen.queryByText(/Não foi possível carregar/)).toBeNull();
    expect(
      screen.queryByRole("button", { name: /Tentar novamente/ }),
    ).toBeNull();
  });

  it("falha ao paginar preserva os itens carregados e retry busca a mesma página", async () => {
    const firstPage = Array.from({ length: 20 }, (_, i) =>
      product({ id: `p${i}`, name: `Item ${i}` }),
    );
    // Primeira página pendente até o cabeçalho montar: é a ordem em que o
    // sentinel existe quando `loading` vira false e o observer liga.
    let resolveFirst!: (items: ReturnType<typeof product>[]) => void;
    mocks.getProductsPage
      .mockImplementationOnce(
        () =>
          new Promise<ReturnType<typeof product>[]>((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockRejectedValueOnce(new Error("rede caiu"))
      .mockResolvedValueOnce([product({ id: "p20", name: "Item 20" })]);

    renderCatalog();
    await waitFor(() =>
      expect(screen.getAllByText(/Loja Central/).length).toBeGreaterThan(0),
    );
    await act(async () => {
      resolveFirst(firstPage);
    });
    expect(await screen.findByText("Item 0")).toBeTruthy();

    await act(async () => {
      observerCallback?.([{ isIntersecting: true }]);
    });

    expect(
      await screen.findByText(/Não foi possível carregar mais itens/),
    ).toBeTruthy();
    // Itens já provados não somem nem viram "vazio" por causa do erro.
    expect(screen.getByText("Item 0")).toBeTruthy();
    expect(screen.queryByText(/Nenhum item encontrado/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Tentar novamente/ }));

    expect(await screen.findByText("Item 20")).toBeTruthy();
    expect(mocks.getProductsPage).toHaveBeenLastCalledWith("biz-1", 1, 20);
  });
});
