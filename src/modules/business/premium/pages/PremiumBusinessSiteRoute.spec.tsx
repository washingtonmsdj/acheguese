import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  resolve: vi.fn(),
}));

vi.mock("react-router-dom", () => ({
  useParams: () => ({ slug: "padaria-x" }),
  Navigate: ({ to }: { to: string }) => <div>redirect:{to}</div>,
  Outlet: () => <div>outlet</div>,
}));

vi.mock("@/shared/components/loading/PageLoader", () => ({
  PageLoader: ({ message }: { message: string }) => <div>{message}</div>,
}));

vi.mock("@/core/business/services/PremiumBusinessSiteResolver", () => ({
  PremiumBusinessSiteResolver: {
    resolve: mocks.resolve,
    buildRoutes: () => ({ home: "/p/padaria-x" }),
  },
}));

vi.mock("@/modules/business/public/hooks", () => ({
  usePublicBusinessSnapshot: () => ({ data: null, isLoading: false }),
  usePublicGastronomySnapshot: () => ({ data: null, isLoading: false }),
}));

vi.mock("@/modules/business/premium/components/PremiumBusinessShell", () => ({
  PremiumBusinessShell: () => <div>shell</div>,
}));

import PremiumBusinessSiteRoute from "./PremiumBusinessSiteRoute";

describe("PremiumBusinessSiteRoute: erro de resolução", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("falha ao resolver mostra erro com retry, sem loader infinito nem /404", async () => {
    mocks.resolve.mockRejectedValueOnce(new Error("backend unavailable"));
    mocks.resolve.mockResolvedValueOnce(null);

    render(<PremiumBusinessSiteRoute />);

    expect(
      await screen.findByText("Não foi possível carregar a empresa"),
    ).toBeTruthy();
    expect(screen.queryByText("redirect:/404")).toBeNull();

    fireEvent.click(screen.getByText("Tentar novamente"));

    // Retry reexecuta; null provado aí sim é /404.
    expect(await screen.findByText("redirect:/404")).toBeTruthy();
    expect(mocks.resolve).toHaveBeenCalledTimes(2);
  });

  it("null provado continua /404 direto", async () => {
    mocks.resolve.mockResolvedValue(null);
    render(<PremiumBusinessSiteRoute />);
    expect(await screen.findByText("redirect:/404")).toBeTruthy();
  });
});
