import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import BusinessDetailsPage from "../BusinessDetailsPage";
import { useActiveBusinessDashboardContext } from "@/modules/business/dashboard/businessDashboardContext";

vi.mock("@/modules/business/dashboard/businessDashboardContext", () => ({
  useActiveBusinessDashboardContext: vi.fn(),
}));

const mockedContext = vi.mocked(useActiveBusinessDashboardContext);

function renderPage(overrides: Record<string, unknown> = {}) {
  mockedContext.mockReturnValue({
    businessId: "perfil-1",
    publicUrl: "/salvador/empresas/padaria-central",
    business: {
      name: "Padaria Central",
      category: "mercado",
      status: "active",
      slug: "padaria-central",
      phone: "71 99999-0000",
      whatsapp: "71 98888-0000",
      email: "contato@padaria.example",
      website: "https://padaria.example",
      business_neighborhood: "Centro",
      business_city: "Salvador",
      business_state: "BA",
      business_address: "Rua A, 10",
      ...overrides,
    },
  } as never);
  return render(
    <MemoryRouter>
      <BusinessDetailsPage />
    </MemoryRouter>,
  );
}

describe("BusinessDetailsPage (onda 311A)", () => {
  it("empresa ativa mostra a página pública", () => {
    renderPage();
    expect(
      screen.getByText("/salvador/empresas/padaria-central"),
    ).toBeInTheDocument();
  });

  it.each(["pending", "suspended", "inactive", "deleted"])(
    "empresa %s não apresenta URL pública como disponível",
    (status) => {
      renderPage({ status });
      expect(
        screen.queryByText("/salvador/empresas/padaria-central"),
      ).not.toBeInTheDocument();
      expect(
        screen.getByText(
          status === "deleted"
            ? "Esta empresa foi desativada e não está disponível publicamente."
            : "A página pública ficará disponível quando a empresa estiver ativa.",
        ),
      ).toBeInTheDocument();
    },
  );

  it("campo só com espaços é 'Não informado', não campo em branco", () => {
    renderPage({ phone: "   ", email: "  ", business_city: "\t" });
    expect(screen.getAllByText("Não informado")).toHaveLength(3);
  });

  it("slug só com espaços não vira '@   '", () => {
    renderPage({ slug: "   " });
    expect(screen.getByText("Ainda não configurado")).toBeInTheDocument();
    expect(screen.queryByText(/@\s+$/)).not.toBeInTheDocument();
  });

  it("valores com espaços nas bordas são exibidos aparados", () => {
    renderPage({ name: "  Padaria Central  ", phone: " 71 99999-0000 " });
    expect(screen.getByText("Padaria Central")).toBeInTheDocument();
    expect(screen.getByText("71 99999-0000")).toBeInTheDocument();
  });
});
