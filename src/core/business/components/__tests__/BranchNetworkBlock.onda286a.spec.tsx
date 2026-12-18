import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getBrandBranches: vi.fn(),
  navigate: vi.fn(),
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => mocks.navigate,
}));

vi.mock("@/core/business/services/NetworkService", () => ({
  NetworkService: { getBrandBranches: mocks.getBrandBranches },
}));

vi.mock("@/core/business/services/BusinessUrlService", () => ({
  BusinessUrlService: {
    resolveById: vi.fn(async () => null),
    getCanonicalUrl: vi.fn(() => "/empresa"),
  },
}));

import BranchNetworkBlock from "../BranchNetworkBlock";

describe("onda286a: BranchNetworkBlock erro != rede vazia", () => {
  beforeEach(() => vi.resetAllMocks());

  it("falha mantem bloco visivel com retry e recupera", async () => {
    mocks.getBrandBranches
      .mockRejectedValueOnce(new Error("backend unavailable"))
      .mockResolvedValueOnce([
        {
          id: "b1",
          profile_id: "p1",
          business_name: "Marca",
          unit_name: "Centro",
          slug: "marca-centro",
          location_id: "l1",
          location_name: "Centro",
          is_headquarters: true,
          status: "active",
        },
      ]);

    render(<BranchNetworkBlock brandHubId="hub-1" businessRole="brand_hub" />);

    expect(
      await screen.findByText(/Nao foi possivel carregar as unidades/),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));

    await waitFor(() => expect(screen.getByText("Centro")).toBeTruthy());
    expect(mocks.getBrandBranches).toHaveBeenCalledTimes(2);
  });

  it("rede legitimamente vazia nao renderiza bloco", async () => {
    mocks.getBrandBranches.mockResolvedValueOnce([]);
    const { container } = render(
      <BranchNetworkBlock brandHubId="hub-1" businessRole="brand_hub" />,
    );
    await waitFor(() => expect(mocks.getBrandBranches).toHaveBeenCalled());
    await waitFor(() => expect(container.firstChild).toBeNull());
  });
});
