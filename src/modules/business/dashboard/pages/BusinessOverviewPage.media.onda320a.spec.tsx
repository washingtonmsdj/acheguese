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
  const complete = {
    phone: "71999999999",
    horario_funcionamento: { segunda: { open: "08:00", close: "18:00", closed: false } },
  };

  it("capa e logo que abrem contam como prontas", () => {
    renderOverview({ ...complete, banner_url: BANNER_REF, logo_url: LOGO_REF });

    expect(screen.getByText("Sua página está completa")).toBeInTheDocument();
  });

  it("referência inválida não conta como capa pronta", () => {
    renderOverview({
      ...complete,
      banner_url: "storage://media-assets/lixo",
      logo_url: LOGO_REF,
    });

    expect(screen.getByText("Falta 1 coisa na sua página")).toBeInTheDocument();
    expect(screen.getByText(/capa/i)).toBeInTheDocument();
  });

  it("endereço vindo só do cadastro estruturado não é cobrado de novo", () => {
    renderOverview({
      ...complete,
      business_address: null,
      address: { street: "Rua A", number: "10" },
      banner_url: BANNER_REF,
      logo_url: LOGO_REF,
    });

    expect(screen.getByText("Sua página está completa")).toBeInTheDocument();
    expect(screen.getByText(/Rua A/)).toBeInTheDocument();
  });
});
