import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  businessId: "empresa-a",
  list: vi.fn(),
}));

vi.mock("../../businessDashboardContext", () => ({
  useActiveBusinessDashboardContext: () => ({
    businessId: mocks.businessId,
    business: {
      name: mocks.businessId === "empresa-a" ? "Padaria A" : "Loja B",
      business_data_id: null,
    },
    publicUrl: null,
  }),
}));

vi.mock("@/core/business/services/businessCatalogService", () => ({
  CATALOG_PRICE_MAX: 99999999.99,
  CATALOG_FIELD_LIMITS: { name: 120, description: 500, category: 80 },
  businessCatalogService: {
    list: mocks.list,
    save: vi.fn(),
    remove: vi.fn(),
  },
}));

vi.mock("@/core/business/services/BusinessGalleryService", () => ({
  businessGalleryService: { list: vi.fn(async () => []) },
}));

import BusinessCatalogPage from "../BusinessCatalogPage";

const item = (id: string, name: string) => ({
  id,
  kind: "product" as const,
  name,
  description: "",
  price: 10,
  active: true,
  category: "",
  image: null,
  createdAt: "2026-01-01T00:00:00Z",
});

function renderPage(client: QueryClient) {
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <BusinessCatalogPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("catálogo do gestor — troca de empresa não vaza estado", () => {
  beforeEach(() => {
    mocks.businessId = "empresa-a";
    mocks.list.mockReset();
    mocks.list.mockImplementation(async (businessId: string) =>
      businessId === "empresa-a"
        ? [item("a1", "Bolo da A")]
        : [item("b1", "Camiseta da B")],
    );
  });

  it("rascunho e busca da empresa A somem ao trocar para a B sem remontar a rota", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const view = renderPage(client);
    expect((await screen.findAllByText("Bolo da A")).length).toBeGreaterThan(0);

    fireEvent.change(
      screen.getByLabelText("Buscar produtos e serviços"),
      { target: { value: "bolo" } },
    );
    fireEvent.click(screen.getByRole("button", { name: /Adicionar item/i }));
    fireEvent.change(await screen.findByLabelText(/Nome/), {
      target: { value: "Rascunho só da A" },
    });

    // A shell renderiza <Outlet> sem key: trocar de empresa mantém a
    // página montada, só o contexto muda.
    mocks.businessId = "empresa-b";
    view.rerender(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <BusinessCatalogPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect((await screen.findAllByText("Camiseta da B")).length).toBeGreaterThan(0);
    expect(screen.queryByDisplayValue("Rascunho só da A")).toBeNull();
    expect(screen.queryByText("Adicionar produto ou serviço")).toBeNull();
    expect(
      (screen.getByLabelText(
        "Buscar produtos e serviços",
      ) as HTMLInputElement).value,
    ).toBe("");
  });

  it("rascunho é preservado enquanto a empresa é a mesma", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const view = renderPage(client);
    expect((await screen.findAllByText("Bolo da A")).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: /Adicionar item/i }));
    fireEvent.change(await screen.findByLabelText(/Nome/), {
      target: { value: "Rascunho da A" },
    });

    view.rerender(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <BusinessCatalogPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(screen.getByDisplayValue("Rascunho da A")).toBeTruthy();
  });
});
