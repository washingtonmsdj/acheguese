import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import PremiumBusinessSiteRoute from "./PremiumBusinessSiteRoute";

const slugState = vi.hoisted(() => ({ current: "empresa-a" }));
const resolveMock = vi.hoisted(() => vi.fn());
const businessSnapshotMock = vi.hoisted(() => vi.fn());
const gastronomySnapshotMock = vi.hoisted(() => vi.fn());

vi.mock("react-router-dom", () => ({
  useParams: () => ({ slug: slugState.current }),
  Navigate: ({ to }: { to: string }) => <div>Navigate:{to}</div>,
  Outlet: () => <div>Outlet</div>,
}));

vi.mock("@/core/business/services/PremiumBusinessSiteResolver", () => ({
  PremiumBusinessSiteResolver: {
    resolve: (...args: unknown[]) => resolveMock(...args),
    buildRoutes: (slug: string) => ({
      home: `/p/${slug}`,
      menu: `/p/${slug}/cardapio`,
      cart: `/p/${slug}/carrinho`,
      checkout: `/p/${slug}/checkout`,
      product: (productSlug: string) => `/p/${slug}/produto/${productSlug}`,
    }),
  },
}));

vi.mock("@/modules/business/public/hooks", () => ({
  usePublicBusinessSnapshot: (...args: unknown[]) => businessSnapshotMock(...args),
  usePublicGastronomySnapshot: (...args: unknown[]) => gastronomySnapshotMock(...args),
}));

vi.mock("@/modules/business/premium/components/PremiumBusinessShell", () => ({
  PremiumBusinessShell: ({
    snapshot,
    children,
  }: {
    snapshot: { name: string };
    children?: unknown;
  }) => (
    <div>
      Shell:{snapshot.name}
      {children as never}
    </div>
  ),
}));

vi.mock("@/shared/components/loading/PageLoader", () => ({
  PageLoader: ({ message }: { message: string }) => <div>{message}</div>,
}));

function resolved(slug: string) {
  return {
    premiumSlug: slug,
    profileId: `profile-${slug}`,
    canonicalBusinessUrl: `/ba/salvador/pituba/empresas/${slug}`,
    territoryRoute: {
      state: "ba",
      city: "salvador",
      territorySlug: "pituba",
      businessSlug: slug,
    },
  };
}

function snapshotOk(name = "Empresa A") {
  return {
    data: { name, verticals: { activeVerticals: [] } },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  };
}

describe("PremiumBusinessSiteRoute", () => {
  beforeEach(() => {
    slugState.current = "empresa-a";
    resolveMock.mockReset();
    businessSnapshotMock.mockReset().mockReturnValue(snapshotOk());
    gastronomySnapshotMock
      .mockReset()
      .mockReturnValue({ data: null, isLoading: false, isError: false, refetch: vi.fn() });
  });

  it("erro ao resolver o slug mostra erro com retry, nunca loading eterno nem 404", async () => {
    resolveMock
      .mockRejectedValueOnce(new Error("rede fora"))
      .mockResolvedValueOnce(resolved("empresa-a"));

    render(<PremiumBusinessSiteRoute />);

    expect(await screen.findByText(/Não foi possível abrir o mini-site/)).toBeInTheDocument();
    expect(screen.queryByText("Navigate:/404")).not.toBeInTheDocument();
    expect(screen.queryByText("Abrindo link premium...")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Tentar novamente/ }));

    expect(await screen.findByText(/Shell:Empresa A/)).toBeInTheDocument();
    expect(resolveMock).toHaveBeenCalledTimes(2);
  });

  it("trocar de slug não mantém o mini-site da empresa anterior na tela", async () => {
    resolveMock.mockResolvedValueOnce(resolved("empresa-a"));
    const { rerender } = render(<PremiumBusinessSiteRoute />);
    expect(await screen.findByText(/Shell:Empresa A/)).toBeInTheDocument();

    slugState.current = "empresa-b";
    resolveMock.mockReturnValueOnce(new Promise(() => {}));
    rerender(<PremiumBusinessSiteRoute />);

    expect(screen.queryByText(/Shell:Empresa A/)).not.toBeInTheDocument();
    expect(screen.getByText("Abrindo link premium...")).toBeInTheDocument();
  });

  it("erro ao ler o snapshot mostra erro com retry, não 404", async () => {
    resolveMock.mockResolvedValueOnce(resolved("empresa-a"));
    const refetch = vi.fn();
    businessSnapshotMock.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch,
    });

    render(<PremiumBusinessSiteRoute />);

    expect(await screen.findByText(/Não foi possível abrir o mini-site/)).toBeInTheDocument();
    expect(screen.queryByText("Navigate:/404")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Tentar novamente/ }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("slug inexistente continua indo para 404", async () => {
    resolveMock.mockResolvedValueOnce(null);

    render(<PremiumBusinessSiteRoute />);

    expect(await screen.findByText("Navigate:/404")).toBeInTheDocument();
  });
});
