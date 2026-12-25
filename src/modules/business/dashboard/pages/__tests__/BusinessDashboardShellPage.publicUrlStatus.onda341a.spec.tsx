import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useOutletContext } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import BusinessDashboardShellPage from "../BusinessDashboardShellPage";
import { useBusiness } from "@/core/business/hooks/useBusiness";
import type { ActiveBusinessDashboardContextValue } from "@/modules/business/dashboard/businessDashboardContext";

vi.mock("@/core/business/hooks/useBusiness", () => ({
  useBusiness: vi.fn(),
}));

// Pior caso: o resolvedor devolve URL para qualquer contexto não-nulo.
// O gate de status é responsabilidade da shell (fonte do contexto).
vi.mock("@/core/business/hooks/useResolvedBusinessPublicUrl", () => ({
  useResolvedBusinessPublicUrl: (ctx: unknown) => ({
    url: ctx ? "/ba/salvador/padaria" : null,
  }),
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
  BusinessManagementIdentity: ({ publicUrl }: { publicUrl?: string | null }) => (
    <div data-testid="identity-public-url">{publicUrl ?? "sem-url"}</div>
  ),
}));

const mockedUseBusiness = vi.mocked(useBusiness);

function ProbePage() {
  const { publicUrl } =
    useOutletContext<ActiveBusinessDashboardContextValue>();
  return <div data-testid="outlet-public-url">{publicUrl ?? "sem-url"}</div>;
}

function renderShell(status: string | undefined) {
  mockedUseBusiness.mockReturnValue({
    business: {
      id: "biz-1",
      name: "Padaria",
      slug: "padaria",
      geographic_path: "ba/salvador",
      is_premium: false,
      status,
    },
    isLoading: false,
  } as unknown as ReturnType<typeof useBusiness>);

  return render(
    <MemoryRouter initialEntries={["/central/empresas/biz-1"]}>
      <Routes>
        <Route
          path="/central/empresas/:businessId"
          element={<BusinessDashboardShellPage navigationItems={[]} />}
        >
          <Route index element={<ProbePage />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe("BusinessDashboardShellPage — publicUrl só com empresa ativa (onda341a)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("empresa active provada mantém a URL pública no contexto e na identidade", () => {
    renderShell("active");
    expect(screen.getByTestId("outlet-public-url")).toHaveTextContent(
      "/ba/salvador/padaria",
    );
    expect(screen.getByTestId("identity-public-url")).toHaveTextContent(
      "/ba/salvador/padaria",
    );
  });

  it.each(["pending", "suspended", "inactive"])(
    "empresa %s não expõe link público morto a nenhuma superfície da Central",
    (status) => {
      renderShell(status);
      expect(screen.getByTestId("outlet-public-url")).toHaveTextContent(
        "sem-url",
      );
      expect(screen.getByTestId("identity-public-url")).toHaveTextContent(
        "sem-url",
      );
    },
  );

  it("status desconhecido/ausente é fail-closed (sem URL)", () => {
    renderShell(undefined);
    expect(screen.getByTestId("outlet-public-url")).toHaveTextContent("sem-url");
    expect(screen.getByTestId("identity-public-url")).toHaveTextContent(
      "sem-url",
    );
  });
});
