import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import BusinessDashboardShellPage from "../BusinessDashboardShellPage";
import { useBusiness } from "@/core/business/hooks/useBusiness";

vi.mock("@/core/business/hooks/useBusiness", () => ({
  useBusiness: vi.fn(),
}));

vi.mock("@/core/business/hooks/useResolvedBusinessPublicUrl", () => ({
  useResolvedBusinessPublicUrl: () => ({ url: null }),
}));

vi.mock("@/core/profiles/contexts/multi-profile-runtime-context", () => ({
  useMultiProfileContext: () => ({ setModuleContext: vi.fn() }),
}));

vi.mock("../../components/BusinessDashboardNavigation", () => ({
  BusinessDashboardNavigation: ({ children }: { children: React.ReactNode }) => (
    <nav>{children}</nav>
  ),
}));

vi.mock("../../components/BusinessManagementIdentity", () => ({
  BusinessManagementIdentity: () => <div data-testid="identity" />,
}));

const mockedUseBusiness = vi.mocked(useBusiness);

function renderShell() {
  return render(
    <MemoryRouter initialEntries={["/central/empresas/empresa-1"]}>
      <Routes>
        <Route
          path="/central/empresas/:businessId"
          element={<BusinessDashboardShellPage navigationItems={[]} />}
        >
          <Route index element={<div>conteúdo da central</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe("BusinessDashboardShellPage — estados de carga (onda 286A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("erro de consulta mostra alerta com retry, nunca tela em branco nem 'não encontrada'", () => {
    const retry = vi.fn();
    mockedUseBusiness.mockReturnValue({
      business: null,
      isLoading: false,
      error: new Error("rede"),
      notFound: false,
      retry,
    });

    renderShell();

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(
      screen.getByText("Não foi possível carregar a empresa"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Empresa não encontrada")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("link", { name: "Voltar para minhas empresas" }),
    ).toHaveAttribute("href", "/central/empresas");
  });

  it("empresa inexistente mostra 'não encontrada' sem retry", () => {
    mockedUseBusiness.mockReturnValue({
      business: null,
      isLoading: false,
      error: new Error("not found"),
      notFound: true,
      retry: vi.fn(),
    });

    renderShell();

    expect(screen.getByText("Empresa não encontrada")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Tentar novamente" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Voltar para minhas empresas" }),
    ).toHaveAttribute("href", "/central/empresas");
  });

  it("sem empresa e sem erro também não renderiza vazio (defensivo, com retry)", () => {
    mockedUseBusiness.mockReturnValue({
      business: null,
      isLoading: false,
      error: null,
      notFound: false,
      retry: vi.fn(),
    });

    renderShell();

    expect(
      screen.getByText("Não foi possível carregar a empresa"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Tentar novamente" }),
    ).toBeInTheDocument();
  });

  it("empresa carregada monta a central normalmente", () => {
    mockedUseBusiness.mockReturnValue({
      business: {
        id: "empresa-1",
        name: "Padaria Central",
        slug: "padaria-central",
        geographic_path: "ba/salvador",
        is_premium: false,
      } as never,
      isLoading: false,
      error: null,
      notFound: false,
      retry: vi.fn(),
    });

    renderShell();

    expect(screen.getByText("conteúdo da central")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
