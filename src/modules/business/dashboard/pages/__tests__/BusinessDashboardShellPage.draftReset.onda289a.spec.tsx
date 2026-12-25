import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes, useOutletContext } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import BusinessDashboardShellPage from "../BusinessDashboardShellPage";
import { useBusiness } from "@/core/business/hooks/useBusiness";
import type { ActiveBusinessDashboardContextValue } from "@/modules/business/dashboard/businessDashboardContext";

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

/** Página filha com rascunho local, como Localização/Horários/Anúncios. */
function DraftPage() {
  const { businessId } =
    useOutletContext<ActiveBusinessDashboardContextValue>();
  const [draft, setDraft] = useState(`endereço de ${businessId}`);
  return (
    <div>
      <p data-testid="draft">{draft}</p>
      <button type="button" onClick={() => setDraft("rascunho editado")}>
        Editar rascunho
      </button>
      <Link to="/central/empresas/empresa-2">Trocar de empresa</Link>
    </div>
  );
}

function renderShell() {
  return render(
    <MemoryRouter initialEntries={["/central/empresas/empresa-1"]}>
      <Routes>
        <Route
          path="/central/empresas/:businessId"
          element={<BusinessDashboardShellPage navigationItems={[]} />}
        >
          <Route index element={<DraftPage />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe("BusinessDashboardShellPage — rascunho não vaza entre empresas (onda 289A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Cache quente: ambas as empresas já carregadas, sem isLoading na troca.
    mockedUseBusiness.mockImplementation((id: string) => ({
      business: {
        id,
        name: `Empresa ${id}`,
        slug: id,
        geographic_path: "ba/salvador",
        is_premium: false,
      } as never,
      isLoading: false,
      error: null,
      notFound: false,
      retry: vi.fn(),
    }));
  });

  it("trocar de empresa remonta a página e descarta o rascunho da anterior", () => {
    renderShell();

    fireEvent.click(screen.getByRole("button", { name: "Editar rascunho" }));
    expect(screen.getByTestId("draft")).toHaveTextContent("rascunho editado");

    fireEvent.click(screen.getByRole("link", { name: "Trocar de empresa" }));

    // Sem remontar, o rascunho da empresa-1 seguiria visível — e salvar
    // gravaria os dados dela na empresa-2.
    expect(screen.getByTestId("draft")).toHaveTextContent(
      "endereço de empresa-2",
    );
    expect(screen.queryByText("rascunho editado")).not.toBeInTheDocument();
  });

  it("sem trocar de empresa, o rascunho em edição é preservado", () => {
    renderShell();

    fireEvent.click(screen.getByRole("button", { name: "Editar rascunho" }));

    expect(screen.getByTestId("draft")).toHaveTextContent("rascunho editado");
    expect(screen.getByText("Empresa empresa-1")).toBeInTheDocument();
  });
});
