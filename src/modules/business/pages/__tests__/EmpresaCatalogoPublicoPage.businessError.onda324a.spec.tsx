import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { configure, fireEvent, render, screen } from "@testing-library/react";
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

vi.mock("@/core/business", () => {
  class BusinessNotFoundError extends Error {
    constructor() {
      super("Empresa não encontrada");
      this.name = "BusinessNotFoundError";
    }
  }
  return {
    BusinessNotFoundError,
    BusinessService: {
      getBusinessById: mocks.getBusinessById,
      getProductsPage: mocks.getProductsPage,
    },
  };
});

vi.mock("@/core/business/hooks/useBusinessNavigation", () => ({
  useBusinessNavigation: () => ({ navigateToBusiness: vi.fn() }),
}));

vi.mock("@/core/business/hooks/useBusinessUrls", () => ({
  useBusinessUrls: () => ({ list: "/empresas" }),
}));

import { BusinessNotFoundError } from "@/core/business";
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

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <EmpresaCatalogoPublicoPage />
    </QueryClientProvider>,
  );
}

describe("EmpresaCatalogoPublicoPage — erro ao ler a empresa (onda 324A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getProductsPage.mockResolvedValue([]);
  });

  it("falha de leitura mostra erro com retry, nunca 'Catálogo indisponível', e recupera", async () => {
    mocks.getBusinessById
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValue(business);

    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Não foi possível carregar/i,
    );
    expect(screen.queryByText("Catálogo indisponível")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Tentar novamente/i }));

    expect(await screen.findByText("Loja Central")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("empresa inexistente continua 'Catálogo indisponível', sem erro/retry", async () => {
    mocks.getBusinessById.mockRejectedValue(new BusinessNotFoundError());

    renderPage();

    expect(await screen.findByText("Catálogo indisponível")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Tentar novamente/i }),
    ).not.toBeInTheDocument();
  });

  it("empresa inativa continua 'Catálogo indisponível', sem erro/retry", async () => {
    mocks.getBusinessById.mockResolvedValue({ ...business, status: "inactive" });

    renderPage();

    expect(await screen.findByText("Catálogo indisponível")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Tentar novamente/i }),
    ).not.toBeInTheDocument();
  });
});
