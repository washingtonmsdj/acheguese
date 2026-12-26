import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import EmpresaDetailLandingPage from "./EmpresaDetailLandingPage";
import { useBusinessProducts } from "@/modules/business/hooks/useBusinessProducts";
import { usePublicBusinessSnapshot } from "@/modules/business/public/hooks";

vi.mock("react-router-dom", () => ({
  useLocation: () => ({ pathname: "/empresa", search: "" }),
  useNavigate: () => vi.fn(),
  useParams: () => ({}),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/core/business/components/seo/BusinessSEO", () => ({ default: () => null }));
vi.mock("@/core/business/services/BusinessService", () => ({
  BusinessService: {
    getSimilarBusinesses: vi.fn(async () => []),
    getBusinessesByIds: vi.fn(async () => []),
  },
}));
vi.mock("@/core/analytics/AnalyticsService", () => ({
  AnalyticsService: { trackPageView: vi.fn() },
}));
vi.mock("@/core/business/services/BusinessUrlService", () => ({
  BusinessUrlService: { getCanonicalUrl: vi.fn(() => undefined) },
}));
vi.mock("@/core/business", () => ({
  BusinessHoursService: {
    getOperationConfig: vi.fn(async () => ({ data: null, error: null })),
    getStatus: vi.fn(async () => ({ data: null, error: null })),
  },
}));
vi.mock("@/core/messaging", () => ({ openBusinessDirectConversation: vi.fn() }));
vi.mock("@/core/session/hooks/useSessionContext", () => ({
  useSessionContext: () => ({ user: null, activeProfile: null }),
}));
vi.mock("@/app/config/lifecycleRegistry", () => ({
  isPlatformCapabilityEnabled: () => false,
}));
vi.mock("@/modules/business/hooks/useCanonicalBusinessFavorite", () => ({
  useCanonicalBusinessFavorite: () => ({ isFavorite: false, toggleFavorite: vi.fn() }),
}));
vi.mock("@/modules/business/hooks/useBusinessRecommendation", () => ({
  useBusinessRecommendation: () => ({
    isRecommended: false,
    toggleRecommendation: vi.fn(),
    loading: false,
  }),
}));
vi.mock("@/modules/business/hooks/useBusinessProducts", () => ({
  useBusinessProducts: vi.fn(),
}));
vi.mock("@/modules/business/company/hooks/useBusinessClaimable", () => ({
  useBusinessClaimable: () => ({ isClaimable: false, isChecking: false }),
}));
vi.mock("@/modules/business/public/hooks", () => ({
  usePublicBusinessSnapshot: vi.fn(),
}));
vi.mock("@/modules/business/company/pages/TerritoryBusinessDetail", () => ({
  TerritoryBusinessDetail: (props: {
    products: readonly unknown[];
    productsLoading?: boolean;
    productsError?: boolean;
    onRetryProducts?: () => void;
  }) => (
    <div>
      <p>{`produtos:${props.products.length}`}</p>
      <p>{`loading:${String(props.productsLoading)}`}</p>
      <p>{`erro:${String(props.productsError)}`}</p>
      <button type="button" onClick={props.onRetryProducts}>
        retry-catálogo
      </button>
    </div>
  ),
}));

const snapshot = {
  identity: { businessId: "data-1" },
  institutional: {
    business: {
      id: "biz-1",
      profile_id: "profile-1",
      name: "Empresa Teste",
      description: "",
      category: "comercio",
      location: { name: "Território" },
    },
    openStatus: { open: null, todayHours: null },
    openingHours: undefined,
    rating: 0,
    reviewCount: 0,
    addressText: null,
    locationText: "Território",
  },
  seo: { description: "", canonical: "/empresa-teste", robots: "index", schemaType: "LocalBusiness" },
};

describe("EmpresaDetailLandingPage — erro de produtos não é ignorado (onda 351A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(usePublicBusinessSnapshot).mockReturnValue({
      data: snapshot,
      isLoading: false,
    } as never);
  });

  it("repassa isError/isLoading ao detalhe e o retry chama refetch", () => {
    const refetch = vi.fn();
    vi.mocked(useBusinessProducts).mockReturnValue({
      products: [],
      isLoading: false,
      isError: true,
      error: new Error("falha de rede"),
      refetch,
    } as never);

    render(
      <EmpresaDetailLandingPage
        routeParams={{ state: "ba", city: "salvador", territorySlug: "centro", slug: "empresa-teste" }}
      />,
    );

    expect(screen.getByText("erro:true")).toBeInTheDocument();
    expect(screen.getByText("loading:false")).toBeInTheDocument();
    expect(screen.getByText("produtos:0")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "retry-catálogo" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});
