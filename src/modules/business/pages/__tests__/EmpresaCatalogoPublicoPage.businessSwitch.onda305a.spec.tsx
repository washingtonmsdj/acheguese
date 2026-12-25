import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  id: "biz-a",
  getBusinessById: vi.fn(),
  getProductsPage: vi.fn(),
}));

vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return {
    ...actual,
    useParams: () => ({ id: mocks.id }),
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

function biz(id: string, name: string) {
  return { id, name, category: "Loja", logo_url: null, banner_url: null };
}

function product(id: string, name: string) {
  return {
    id,
    name,
    description: null,
    price: 10,
    image_url: null,
    category: "geral",
    active: true,
    featured: false,
    promotion: false,
  };
}

function renderPage(client: QueryClient) {
  return (
    <QueryClientProvider client={client}>
      <EmpresaCatalogoPublicoPage />
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.id = "biz-a";
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
  mocks.getBusinessById.mockImplementation(async (id: string) =>
    id === "biz-a" ? biz("biz-a", "Empresa A") : biz("biz-b", "Empresa B"),
  );
  mocks.getProductsPage.mockImplementation(async (id: string) =>
    id === "biz-a"
      ? [product("p-a", "Produto só da A")]
      : [product("p-b", "Produto só da B")],
  );
});

describe("EmpresaCatalogoPublicoPage — troca de empresa (onda 305A)", () => {
  it("trocar o id na mesma rota não mostra busca nem produtos da empresa anterior", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const { rerender } = render(renderPage(client));
    expect(await screen.findByText("Produto só da A")).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText("Buscar no catálogo..."), {
      target: { value: "busca só da A" },
    });

    // Mesma rota, novo parâmetro: o React Router mantém o componente montado.
    mocks.id = "biz-b";
    rerender(renderPage(client));

    expect(await screen.findByText("Produto só da B")).toBeTruthy();
    expect(screen.queryByText("Produto só da A")).toBeNull();
    const search = screen.getByPlaceholderText(
      "Buscar no catálogo...",
    ) as HTMLInputElement;
    expect(search.value).toBe("");
  });

  it("resposta tardia da empresa anterior não sobrescreve a atual", async () => {
    let resolveA: (value: ReturnType<typeof product>[]) => void = () => {};
    mocks.getProductsPage.mockImplementation((id: string) =>
      id === "biz-a"
        ? new Promise((resolve) => {
            resolveA = resolve;
          })
        : Promise.resolve([product("p-b", "Produto só da B")]),
    );
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const { rerender } = render(renderPage(client));
    await waitFor(() =>
      expect(mocks.getProductsPage).toHaveBeenCalledWith("biz-a", 0, 20),
    );

    mocks.id = "biz-b";
    rerender(renderPage(client));
    expect(await screen.findByText("Produto só da B")).toBeTruthy();

    await act(async () => {
      resolveA([product("p-a", "Produto só da A")]);
    });
    expect(screen.queryByText("Produto só da A")).toBeNull();
    expect(screen.getByText("Produto só da B")).toBeTruthy();
  });
});
