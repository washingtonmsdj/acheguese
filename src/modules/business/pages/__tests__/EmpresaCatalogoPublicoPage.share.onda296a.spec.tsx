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

vi.mock("sonner", () => ({
  toast: { success: mocks.toastSuccess, error: mocks.toastError },
}));

vi.mock("@/core/business", () => ({
  BusinessService: {
    getBusinessById: mocks.getBusinessById,
    getProductsPage: mocks.getProductsPage,
  },
}));

vi.mock("@/modules/business/hooks/useBusinessNavigation", () => ({
  useBusinessNavigation: () => ({ navigateToBusiness: vi.fn() }),
}));

vi.mock("@/modules/business/hooks/useBusinessUrls", () => ({
  useBusinessUrls: () => ({ list: "/empresas" }),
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

function setNavigator(share: unknown, writeText: unknown) {
  Object.defineProperty(window.navigator, "share", {
    value: share,
    configurable: true,
  });
  Object.defineProperty(window.navigator, "clipboard", {
    value: writeText ? { writeText } : undefined,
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
  const button = await screen.findByRole("button", {
    name: "Compartilhar link",
  });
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

describe("catálogo público — compartilhar (onda296a)", () => {
  it("cancelar o share nativo (AbortError) não copia nem anuncia sucesso", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setNavigator(
      vi.fn().mockRejectedValue(new DOMException("cancelado", "AbortError")),
      writeText,
    );

    await renderAndShare();

    await waitFor(() => expect(mocks.toastSuccess).not.toHaveBeenCalled());
    expect(writeText).not.toHaveBeenCalled();
    expect(mocks.toastError).not.toHaveBeenCalled();
  });

  it("erro real do share nativo cai para clipboard com sucesso honesto", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setNavigator(
      vi.fn().mockRejectedValue(new Error("share indisponível")),
      writeText,
    );

    await renderAndShare();

    await waitFor(() =>
      expect(mocks.toastSuccess).toHaveBeenCalledWith("Link copiado!"),
    );
    expect(writeText).toHaveBeenCalledWith(window.location.href);
  });

  it("sem share nativo copia o link direto", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setNavigator(undefined, writeText);

    await renderAndShare();

    await waitFor(() =>
      expect(mocks.toastSuccess).toHaveBeenCalledWith("Link copiado!"),
    );
    expect(writeText).toHaveBeenCalledWith(window.location.href);
  });

  it("clipboard indisponível não vira sucesso falso", async () => {
    setNavigator(undefined, undefined);

    await renderAndShare();

    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith(
        "Não foi possível copiar o link.",
      ),
    );
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
  });
});
