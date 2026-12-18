import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const getBusinessAnalyticsSummary = vi.fn();

vi.mock("@/core/business/services/business-analytics.service", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("@/core/business/services/business-analytics.service")
  >();
  return {
    ...actual,
    getBusinessAnalyticsSummary: (...args: unknown[]) =>
      getBusinessAnalyticsSummary(...args),
  };
});

vi.mock("@/modules/business/dashboard/businessDashboardContext", () => ({
  useActiveBusinessDashboardContext: () => ({
    business: { business_data_id: "biz-1" },
  }),
}));

import BusinessAnalyticsPage from "./BusinessAnalyticsPage";

describe("BusinessAnalyticsPage variação (onda 319A)", () => {
  it("métrica nova sem base anterior mostra 'Novo no período', nunca +100%", async () => {
    getBusinessAnalyticsSummary.mockResolvedValue({
      views: 5,
      whatsappClicks: 0,
      phoneClicks: 15,
      routeClicks: 0,
      favorites: 0,
      shares: 0,
      previous: {
        views: 0,
        whatsappClicks: 0,
        phoneClicks: 10,
        routeClicks: 0,
        favorites: 0,
        shares: 0,
      },
    });
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={queryClient}>
        <BusinessAnalyticsPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Novo no período")).toBeInTheDocument();
    expect(screen.queryByText("+100%")).not.toBeInTheDocument();
    // Com base anterior a variação real segue exibida; 0 x 0 é 0% provado.
    expect(screen.getByText("+50%")).toBeInTheDocument();
    expect(screen.getAllByText("0%").length).toBeGreaterThan(0);
  });
});
