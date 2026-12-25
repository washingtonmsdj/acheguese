import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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

const summary = {
  views: 42,
  whatsappClicks: 3,
  phoneClicks: 1,
  routeClicks: 2,
  favorites: 1,
  shares: 0,
  previous: {
    views: 21,
    whatsappClicks: 1,
    phoneClicks: 1,
    routeClicks: 1,
    favorites: 0,
    shares: 0,
  },
};

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <BusinessAnalyticsPage />
    </QueryClientProvider>,
  );
  return queryClient;
}

describe("BusinessAnalyticsPage erro de atualização (onda 350A)", () => {
  it("erro sem leitura provada oferece nova tentativa e recupera", async () => {
    getBusinessAnalyticsSummary
      .mockReset()
      .mockRejectedValueOnce(new Error("falha"))
      .mockResolvedValue(summary);
    renderPage();

    const retry = await screen.findByRole("button", { name: "Tentar novamente" });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Não foi possível carregar as métricas agora.",
    );
    fireEvent.click(retry);

    expect(await screen.findByText("42")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("erro ao atualizar não apaga métricas já provadas", async () => {
    getBusinessAnalyticsSummary
      .mockReset()
      .mockResolvedValueOnce(summary)
      .mockRejectedValue(new Error("falha"));
    const queryClient = renderPage();

    expect(await screen.findByText("42")).toBeInTheDocument();
    await queryClient.invalidateQueries({ queryKey: ["business-analytics"] });

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "exibindo a última leitura",
      ),
    );
    expect(screen.getByText("42")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Tentar novamente" }),
    ).toBeInTheDocument();
  });
});
