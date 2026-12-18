import { beforeEach, describe, expect, it, vi } from "vitest";

const result = vi.hoisted(() => ({
  current: { data: null as unknown, error: null as unknown },
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const chain: Record<string, unknown> = {};
      chain.select = () => chain;
      chain.eq = () => chain;
      chain.order = () => Promise.resolve(result.current);
      chain.single = () => Promise.resolve(result.current);
      return chain;
    },
  },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {},
}));
vi.mock("@/core/analytics/AnalyticsService", () => ({
  AnalyticsService: {},
}));
vi.mock("@/core/reviews/services/ReviewsService", () => ({
  ReviewsService: {},
}));
vi.mock("@/core/infrastructure/edge-functions/edgeFunctionBroker", () => ({
  invokeSupabaseBroker: vi.fn(),
  invokeSupabaseBrokerCommand: vi.fn(),
}));

import { getActiveCoupons, getCouponById } from "../business.admin";

const outage = { code: "08006", message: "connection failure" };
const validCoupon = {
  id: "c1",
  codigo: "NORDESTE10",
  titulo: "10% off",
  description: null,
  tipo: "porcentagem",
  desconto: "10",
  validade: null,
  max_usos: null,
  usos: 0,
  business_logo: null,
  business_name: "Loja",
  neighborhood: null,
  is_active: true,
};

describe("cupons publicos: erro != vazio/nao encontrado (onda 29)", () => {
  beforeEach(() => {
    result.current = { data: null, error: null };
  });

  it("lista: outage propaga, zero confirmado e []", async () => {
    result.current = { data: null, error: outage };
    await expect(getActiveCoupons()).rejects.toEqual(outage);

    result.current = { data: [], error: null };
    await expect(getActiveCoupons()).resolves.toEqual([]);

    result.current = { data: [validCoupon], error: null };
    await expect(getActiveCoupons()).resolves.toHaveLength(1);
  });

  it("detalhe: outage propaga, PGRST116 e ausencia genuina (null)", async () => {
    result.current = { data: null, error: outage };
    await expect(getCouponById("c1")).rejects.toEqual(outage);

    result.current = {
      data: null,
      error: { code: "PGRST116", message: "no rows" },
    };
    await expect(getCouponById("c1")).resolves.toBeNull();

    result.current = { data: validCoupon, error: null };
    await expect(getCouponById("c1")).resolves.toMatchObject({ id: "c1" });
  });
});
