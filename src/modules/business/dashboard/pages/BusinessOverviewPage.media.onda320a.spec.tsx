import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

const business = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));

vi.mock("@/modules/business/dashboard/businessDashboardContext", () => ({
  useActiveBusinessDashboardContext: () => ({
    businessId: "biz-1",
    business: business.current,
  }),
}));

vi.mock("@/core/session/hooks/useSessionContext", () => ({
  useSessionContext: () => ({
    activeProfile: null,
    profiles: [],
    switchProfile: vi.fn(),
  }),
}));

vi.mock("@/core/messaging/services/BusinessDirectMessagingService", () => ({
  businessDirectMessagingService: { listConversationPreviews: vi.fn() },
}));

vi.mock("@/core/messaging/routes/messagingRoutes", () => ({
  messagingRoutes: { inbox: () => "/mensagens", thread: () => "/mensagens/1" },
}));

import BusinessOverviewPage from "./BusinessOverviewPage";

const OWNER = "11111111-1111-4111-8111-111111111111";
const ASSET = "22222222-2222-4222-8222-222222222222";
const BANNER_REF = `storage://media-assets/${OWNER}/business_banner/v1/${ASSET}.jpg`;
const LOGO_REF = `storage://media-assets/${OWNER}/business_logo/v1/${ASSET}.jpg`;

function renderOverview(overrides: Record<string, unknown>) {
  business.current = {
    profile_id: "profile-1",
    name: "Padaria Central",
    category: "alimentacao",
    description: "Pães artesanais",
    business_address: "Rua A, 10",
    phone: null,
    status: "active",
    rating: 0,
    total_reviews: 0,
    horario_funcionamento: {},
    banner_url: null,
    logo_url: null,
    ...overrides,
  };
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <BusinessOverviewPage messagingAvailable={false} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("BusinessOverviewPage capa/logo (onda 320A)", () => {
  it("resolve referências storage:// canônicas em vez de usá-las cruas no img", () => {
    renderOverview({ banner_url: BANNER_REF, logo_url: LOGO_REF });

    const cover = screen.getByAltText("Capa de Padaria Central");
    const logo = screen.getByAltText("Logo de Padaria Central");
    expect(cover.getAttribute("src")).toContain(
      `/storage/v1/object/public/media-assets/${OWNER}/business_banner/v1/${ASSET}.jpg`,
    );
    expect(logo.getAttribute("src")).toContain(
      `/storage/v1/object/public/media-assets/${OWNER}/business_logo/v1/${ASSET}.jpg`,
    );
    expect(cover.getAttribute("src")).not.toMatch(/^storage:\/\//);
    expect(screen.getByText("2 imagens")).toBeInTheDocument();
    expect(screen.queryByText("Adicione uma capa")).not.toBeInTheDocument();
    expect(screen.queryByText("Adicione um logo")).not.toBeInTheDocument();
  });

  it("referência inválida não conta como capa presente nem renderiza img quebrado", () => {
    renderOverview({
      banner_url: "storage://media-assets/lixo",
      logo_url: LOGO_REF,
    });

    expect(screen.queryByAltText("Capa de Padaria Central")).not.toBeInTheDocument();
    expect(screen.getByText("Sem capa")).toBeInTheDocument();
    expect(screen.getByText("Adicione uma capa")).toBeInTheDocument();
    expect(screen.getByText("1 imagem")).toBeInTheDocument();
  });
});
