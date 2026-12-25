import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  user: { id: "user-1" } as { id: unknown } | null,
  query: {
    data: undefined as unknown,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  },
  queryOptions: null as null | {
    enabled?: boolean;
    queryFn: () => Promise<unknown>;
  },
  catalog: null as unknown,
  checkout: vi.fn(),
  portal: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: (options: typeof state.queryOptions) => {
    state.queryOptions = options;
    return state.query;
  },
}));
vi.mock("@/core/auth/hooks/useAuth", () => ({
  useAuth: () => ({ user: state.user }),
}));
vi.mock("@/core/billing/services/BillingService", () => ({
  BillingService: {
    redirectToCheckout: state.checkout,
    redirectToPortal: state.portal,
  },
}));
vi.mock("@/core/billing/services/CatalogService", () => ({
  CatalogService: { getEligibleCatalog: vi.fn(async () => state.catalog) },
  validCatalogPriceCents: (value: unknown) =>
    typeof value === "number" && Number.isInteger(value) && value >= 0
      ? value
      : null,
}));
vi.mock("sonner", () => ({ toast: { error: state.toastError } }));

import { DriverSubscriptionCard } from "./DriverSubscriptionCard";

const plan = (patch: Record<string, unknown> = {}) => ({
  id: "plan-1",
  item_code: "driver-pro",
  item_name: "Pro",
  vertical: "mobility_driver",
  pricing_model: "subscription",
  description: null,
  features: ["Prioridade"],
  is_featured: false,
  pricing_policy: { price_cents: 1990 },
  ...patch,
});

beforeEach(() => {
  vi.clearAllMocks();
  state.user = { id: "user-1" };
  state.query = {
    data: undefined,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  };
  state.queryOptions = null;
  state.catalog = { vertical_packages: [plan()] };
  state.checkout.mockResolvedValue(undefined);
  state.portal.mockResolvedValue(undefined);
});

describe("DriverSubscriptionCard onda332b", () => {
  it("sem sessão provada não afirma nenhum plano nem habilita a query", () => {
    for (const user of [null, { id: "  " }, { id: 42 }]) {
      state.user = user as never;
      const { unmount } = render(<DriverSubscriptionCard />);
      expect(screen.getByText(/Planos indisponíveis/)).toBeTruthy();
      expect(screen.queryByText(/Nenhum plano publicado/)).toBeNull();
      expect(screen.queryByRole("button")).toBeNull();
      expect(state.queryOptions?.enabled).toBe(false);
      unmount();
    }
  });

  it("modalidade fora do contrato é indisponível, sem crash nem checkout", () => {
    render(<DriverSubscriptionCard service={"taxi" as never} />);
    expect(screen.getByText(/Planos indisponíveis/)).toBeTruthy();
    expect(state.queryOptions?.enabled).toBe(false);
    expect(state.checkout).not.toHaveBeenCalled();
  });

  it("catálogo malformado lança na leitura (erro), nunca vira vazio", async () => {
    render(<DriverSubscriptionCard />);
    for (const catalog of [
      null,
      {},
      { vertical_packages: "x" },
      { vertical_packages: [null] },
      { vertical_packages: [plan({ item_code: " " })] },
      { vertical_packages: [plan({ features: "Prioridade" })] },
      { vertical_packages: [plan({ is_featured: "false" })] },
      { vertical_packages: [plan(), plan()] },
    ]) {
      state.catalog = catalog;
      await expect(state.queryOptions?.queryFn()).rejects.toThrow(
        /fora do contrato/,
      );
    }
  });

  it("catálogo válido filtra a vertical e mantém plano comprável", async () => {
    render(<DriverSubscriptionCard service="motoboy" />);
    state.catalog = {
      vertical_packages: [
        plan({ vertical: "mobility_courier", item_code: "courier-pro" }),
        plan({ id: "plan-2", item_code: "driver-pro" }),
      ],
    };
    const plans = (await state.queryOptions?.queryFn()) as Array<{
      item_code: string;
    }>;
    expect(plans.map((item) => item.item_code)).toEqual(["courier-pro"]);
  });

  it("duplo clique no mesmo tick abre um único checkout", () => {
    state.query.data = [plan()];
    render(<DriverSubscriptionCard />);
    const button = screen.getByRole("button", { name: /Escolher plano/ });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(state.checkout).toHaveBeenCalledTimes(1);
    expect(state.checkout).toHaveBeenCalledWith(
      expect.objectContaining({ planCode: "driver-pro" }),
    );
  });

  it("vazio provado continua sendo nenhum plano publicado", () => {
    state.query.data = [];
    render(<DriverSubscriptionCard />);
    expect(
      screen.getByText(/Nenhum plano publicado para esta modalidade/),
    ).toBeTruthy();
  });
});
