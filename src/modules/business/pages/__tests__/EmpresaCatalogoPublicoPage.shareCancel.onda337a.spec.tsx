import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getBusinessById: vi.fn(),
  getProductsPage: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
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

vi.mock("sonner", () => ({
  toast: { success: mocks.toastSuccess, error: mocks.toastError },
}));

import EmpresaCatalogoPublicoPage from "../EmpresaCatalogoPublicoPage";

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

function stubNavigator(share: unknown, writeText: unknown) {
  Object.defineProperty(window.navigator, "share", {
    value: share,
    configurable: true,
  });
  Object.defineProperty(window.navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
}

async function renderAndShare() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <EmpresaCatalogoPublicoPage />
    </QueryClientProvider>,
  );
  const button = await screen.findByLabelText("Compartilhar link");
  fireEvent.click(button);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
  mocks.getBusinessById.mockResolvedValue(business);
  mocks.getProductsPage.mockResolvedValue([]);
});

describe("catálogo público — compartilhar cancelado não vira cópia (onda337a)", () => {
  it("cancelar o compartilhamento nativo não copia nem anuncia sucesso", async () => {
    const abort = new Error("cancelado");
    abort.name = "AbortError";
    const share = vi.fn().mockRejectedValue(abort);
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubNavigator(share, writeText);

    await renderAndShare();

    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    // Dá tempo de um fallback indevido acontecer antes de afirmar a ausência.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(writeText).not.toHaveBeenCalled();
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
    expect(mocks.toastError).not.toHaveBeenCalled();
  });

  it("falha real do compartilhamento ainda cai para copiar o link", async () => {
    const share = vi.fn().mockRejectedValue(new Error("sem app"));
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubNavigator(share, writeText);

    await renderAndShare();

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(mocks.toastSuccess).toHaveBeenCalledWith("Link copiado!");
    expect(mocks.toastError).not.toHaveBeenCalled();
  });

  it("sem compartilhamento nativo, copia; se a cópia falha, erro honesto", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("negado"));
    stubNavigator(undefined, writeText);

    await renderAndShare();

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
    expect(mocks.toastError).toHaveBeenCalledWith(
      "Não foi possível copiar o link.",
    );
  });
});
