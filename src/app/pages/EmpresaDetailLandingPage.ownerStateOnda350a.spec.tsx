import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import EmpresaDetailLandingPage from "./EmpresaDetailLandingPage";
import { BusinessService } from "@/core/business/services/BusinessService";
import { BusinessHoursService } from "@/core/business";
import { usePublicBusinessSnapshot } from "@/modules/business/public/hooks";

vi.mock("react-router-dom", () => ({
  useLocation: () => ({ pathname: "/empresa", search: "" }),
  useNavigate: () => vi.fn(),
  useParams: () => ({}),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/core/business/components/seo/BusinessSEO", () => ({ default: () => null }));
vi.mock("@/core/business/services/BusinessService", () => ({
  BusinessService: { getSimilarBusinesses: vi.fn(), getBusinessesByIds: vi.fn() },
}));
vi.mock("@/core/analytics/AnalyticsService", () => ({
  AnalyticsService: { trackPageView: vi.fn() },
}));
vi.mock("@/core/business/services/BusinessUrlService", () => ({
  BusinessUrlService: { getCanonicalUrl: vi.fn(() => undefined) },
}));
vi.mock("@/core/business", () => ({
  BusinessHoursService: { getOperationConfig: vi.fn(), getStatus: vi.fn() },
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
  useBusinessProducts: () => ({ products: [] }),
}));
vi.mock("@/modules/business/company/hooks/useBusinessClaimable", () => ({
  useBusinessClaimable: () => ({ isClaimable: false, isChecking: false }),
}));
vi.mock("@/modules/business/public/hooks", () => ({
  usePublicBusinessSnapshot: vi.fn(),
}));
vi.mock("@/modules/business/company/pages/TerritoryBusinessDetail", () => ({
  TerritoryBusinessDetail: (props: {
    business: { name: string };
    nearbyBusinesses: readonly { id: string; name: string }[];
    openStatus: { open: boolean | null; todayHours: string | null };
  }) => (
    <div>
      <h1>{props.business.name}</h1>
      <p>{`status:${String(props.openStatus.open)}:${props.openStatus.todayHours ?? ""}`}</p>
      {props.nearbyBusinesses.map((item) => (
        <span key={item.id}>{item.name}</span>
      ))}
    </div>
  ),
}));

function snapshotFor(slug: string) {
  const suffix = slug === "empresa-a" ? "a" : "b";
  return {
    identity: { businessId: `data-${suffix}` },
    institutional: {
      business: {
        id: `biz-${suffix}`,
        profile_id: `profile-${suffix}`,
        name: `Empresa ${suffix.toUpperCase()}`,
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
    seo: { description: "", canonical: `/${slug}`, robots: "index", schemaType: "LocalBusiness" },
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

const route = (slug: string) => ({
  routeParams: { state: "ba", city: "salvador", territorySlug: "centro", slug },
});

describe("EmpresaDetailLandingPage — estado com dono (onda 350A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(usePublicBusinessSnapshot).mockImplementation(
      (params: { slug?: string }) =>
        ({ data: snapshotFor(params.slug ?? ""), isLoading: false }) as never,
    );
  });

  it("troca de empresa não exibe relacionadas nem fechamento temporário da anterior", async () => {
    const hoursB = deferred<never>();
    const similarB = deferred<never>();
    vi.mocked(BusinessHoursService.getOperationConfig).mockImplementation(
      (id: string) =>
        (id === "data-a"
          ? Promise.resolve({
              data: {
                is_temporarily_closed: true,
                temporarily_closed_until: null,
                temporarily_closed_reason: "Fechado A",
              },
              error: null,
            })
          : hoursB.promise) as never,
    );
    vi.mocked(BusinessHoursService.getStatus).mockImplementation(
      (id: string) =>
        (id === "data-a"
          ? Promise.resolve({ data: null, error: null })
          : hoursB.promise) as never,
    );
    vi.mocked(BusinessService.getSimilarBusinesses).mockImplementation(
      (profileId: string) =>
        (profileId === "profile-a"
          ? Promise.resolve([{ id: "rel-a", name: "Relacionada A", category: "comercio" }])
          : similarB.promise) as never,
    );
    vi.mocked(BusinessService.getBusinessesByIds).mockResolvedValue([] as never);

    const { rerender } = render(<EmpresaDetailLandingPage {...route("empresa-a")} />);
    expect(await screen.findByText("Relacionada A")).toBeInTheDocument();
    expect(await screen.findByText("status:false:Fechado A")).toBeInTheDocument();

    rerender(<EmpresaDetailLandingPage {...route("empresa-b")} />);

    expect(screen.getByText("Empresa B")).toBeInTheDocument();
    expect(screen.queryByText("Relacionada A")).not.toBeInTheDocument();
    expect(screen.queryByText("status:false:Fechado A")).not.toBeInTheDocument();
    expect(screen.getByText("status:null:")).toBeInTheDocument();

    await act(async () => {
      hoursB.resolve({
        data: {
          is_temporarily_closed: true,
          temporarily_closed_until: null,
          temporarily_closed_reason: "Fechado B",
        },
        error: null,
      } as never);
      similarB.resolve([
        { id: "rel-b", name: "Relacionada B", category: "comercio" },
      ] as never);
    });
    expect(await screen.findByText("Relacionada B")).toBeInTheDocument();
    expect(await screen.findByText("status:false:Fechado B")).toBeInTheDocument();
  });
});
