import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

const localitiesMock = vi.fn();
const territoryMock = vi.fn();

vi.mock("react-router-dom", () => ({
  useNavigate: () => vi.fn(),
  useOutletContext: () => null,
}));

vi.mock("@/core/routing/hooks", () => ({
  useAppUrls: () => ({
    auth: { login: "/login" },
    community: { feed: "/comunidade", lostAndFoundDetail: (id: string) => `/achados/${id}` },
  }),
}));

vi.mock("@/shared/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock("@/core/community-lost-found/services", () => ({
  lostFoundService: { createPostWithImage: vi.fn() },
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({
    user: { id: "user-1" },
    activeProfile: { id: "profile-1" },
  }),
}));

vi.mock("@/core/location/hooks/useLocationCascade", () => ({
  useCityLocalities: (...args: unknown[]) => localitiesMock(...args),
}));

vi.mock("@/core/location/hooks/useUserTerritory", () => ({
  useUserTerritory: () => territoryMock(),
}));

vi.mock("@/core/community-experience/access", () => ({
  CommunityPortalGate: () => null,
  useCommunityAccess: () => ({ isLoading: false, can: { create_post: true } }),
}));

vi.mock("@/core/community-experience/utils/communityRouteTerritory", () => ({
  resolveCommunityRouteDefaultLocationId: () => null,
}));

import NovoAchadoPerdidoPage from "./NovoAchadoPerdidoPage";

beforeEach(() => {
  localitiesMock.mockReset();
  territoryMock.mockReset();
  territoryMock.mockReturnValue({
    homeDistrict: { id: "pituba", name: "Pituba" },
    homeCity: { id: "ssa", name: "Salvador" },
    hasHome: true,
    loading: false,
  });
});

describe("NovoAchadoPerdidoPage - bairros honestos (onda 285B)", () => {
  it("erro ao carregar bairros mostra alerta com retry, nao afirma vazio e bloqueia publicar", () => {
    const retryLocalities = vi.fn();
    localitiesMock.mockReturnValue({
      localities: [],
      loadingLocalities: false,
      localitiesError: "Não foi possível carregar os bairros desta cidade.",
      retryLocalities,
    });

    render(<NovoAchadoPerdidoPage />);

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Não foi possível carregar os bairros desta cidade.",
    );
    expect(screen.queryByText(/Não há bairros\/regiões carregados/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publicar" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(retryLocalities).toHaveBeenCalledTimes(1);
  });

  it("vazio legitimo mantem aviso de sem bairros e publicar liberado", () => {
    territoryMock.mockReturnValue({
      homeDistrict: null,
      homeCity: { id: "ssa", name: "Salvador" },
      hasHome: true,
      loading: false,
    });
    localitiesMock.mockReturnValue({
      localities: [],
      loadingLocalities: false,
      localitiesError: null,
      retryLocalities: vi.fn(),
    });

    render(<NovoAchadoPerdidoPage />);

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText(/Não há bairros\/regiões carregados/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publicar" })).not.toBeDisabled();
  });
});
