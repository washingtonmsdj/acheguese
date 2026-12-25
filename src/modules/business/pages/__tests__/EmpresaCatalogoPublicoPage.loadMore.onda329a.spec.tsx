import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { configure, fireEvent, render, screen, waitFor } from "@testing-library/react";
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

const firstPage = Array.from({ length: 20 }, (_, i) =>
  product({ id: `p${i}`, name: `Item ${i}` }),
);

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

describe("catálogo público — paginação alcançável sem depender do sentinel (onda329a)", () => {
  it("página cheia declara que há mais e o botão carrega a próxima página", async () => {
    mocks.getProductsPage
      .mockResolvedValueOnce(firstPage)
      .mockResolvedValueOnce([product({ id: "p20", name: "Item 20" })]);

    renderCatalog();

    expect(await screen.findByText("Item 0")).toBeTruthy();
    const button = await screen.findByRole("button", {
      name: /Carregar mais itens/,
    });

    fireEvent.click(button);

    expect(await screen.findByText("Item 20")).toBeTruthy();
    expect(mocks.getProductsPage).toHaveBeenCalledWith("biz-1", 1, 20);
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: /Carregar mais itens/ }),
      ).toBeNull(),
    );
  });

  it("última página parcial não oferece carregar mais", async () => {
    mocks.getProductsPage.mockResolvedValue([
      product({ id: "p1", name: "Bolo de cenoura" }),
    ]);

    renderCatalog();

    expect(await screen.findByText("Bolo de cenoura")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: /Carregar mais itens/ }),
    ).toBeNull();
  });

  it("clique repetido e sentinel juntos não pulam página", async () => {
    let resolveSecondPage: (value: unknown[]) => void = () => {};
    mocks.getProductsPage
      .mockResolvedValueOnce(firstPage)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecondPage = resolve as (value: unknown[]) => void;
          }),
      );

    renderCatalog();

    const button = await screen.findByRole("button", {
      name: /Carregar mais itens/,
    });
    fireEvent.click(button);
    fireEvent.click(button);
    observerCallback?.([{ isIntersecting: true }]);

    await waitFor(() =>
      expect(mocks.getProductsPage).toHaveBeenCalledTimes(2),
    );
    expect(mocks.getProductsPage).toHaveBeenLastCalledWith("biz-1", 1, 20);

    resolveSecondPage([product({ id: "p20", name: "Item 20" })]);
    expect(await screen.findByText("Item 20")).toBeTruthy();
    expect(mocks.getProductsPage).toHaveBeenCalledTimes(2);
  });
});
