import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Onda 285B (Mobilidade pausada, sem flip): ofertas do motorista.
 * Erro de leitura do broker nao pode virar "sem ofertas" (null/[]) e
 * aceite so e sucesso com ack consistente do broker. Vazio legitimo
 * (sem oferta, trust/capacidade) continua null/[].
 */

const {
  listDriverOffers,
  acceptRideAtomic,
  canCurrentReceiveOperationalCall,
  getDriverOfferCapabilities,
  getStatus,
} = vi.hoisted(() => ({
  listDriverOffers: vi.fn(),
  acceptRideAtomic: vi.fn(),
  canCurrentReceiveOperationalCall: vi.fn(),
  getDriverOfferCapabilities: vi.fn(),
  getStatus: vi.fn(),
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock("@/integrations/supabase", () => ({
  supabase: { from: vi.fn() },
}));
vi.mock("@/core/trust", () => ({
  TRUST_ACTOR_ROLES: { DRIVER: "driver", COURIER: "courier" },
  TrustPolicyReadService: { canCurrentReceiveOperationalCall },
}));
vi.mock("../MobilityRpcService", () => ({
  MobilityRpcService: { listDriverOffers, acceptRideAtomic },
}));
vi.mock("../MobilityDispatchConfigService", () => ({
  MobilityDispatchConfigService: {
    getConfig: () => ({
      offerTimeoutSeconds: 600,
      requiresVerification: false,
      requiresSubscription: false,
    }),
  },
}));
vi.mock("../DriverAvailabilityService", () => ({
  DriverAvailabilityService: { getStatus },
}));
vi.mock("../mobility.queries", () => ({ getDriverOfferCapabilities }));

import { MobilityOfferService } from "../MobilityOfferService";

const DRIVER = "driver-1";
const brokerRow = (overrides: Record<string, unknown> = {}) => ({
  id: "ride-1",
  origin: "Rua A, Centro, Salvador, BA",
  destination: "Rua B, Barra, Salvador, BA",
  origin_lat: -12.97,
  origin_lng: -38.5,
  destination_lat: -13.0,
  destination_lng: -38.53,
  location_precision: "coarse_2dp",
  suggested_price: 25,
  payment_method: "pix",
  created_at: new Date().toISOString(),
  driver_assigned_at: new Date().toISOString(),
  scheduled_for: null,
  ride_mode: "ride",
  driver_profile_id: DRIVER,
  package_size: null,
  source_type: null,
  status: "driver_assigned",
  risk_level: null,
  dispatch_policy: null,
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  canCurrentReceiveOperationalCall.mockResolvedValue({
    allowed: true,
    decision: null,
  });
  getDriverOfferCapabilities.mockResolvedValue({
    can_do_delivery: true,
    can_do_rides: true,
    is_verified: true,
    is_suspended: false,
    license_currently_valid: true,
    subscription_active: true,
  });
  getStatus.mockResolvedValue({
    isOnline: true,
    isAvailable: true,
    activeRideId: null,
    currentLocation: { lat: -12.97, lng: -38.5 },
  });
});

describe("ofertas do motorista: erro != vazio (onda 285B)", () => {
  it("getExclusiveOffer propaga erro do broker em vez de null", async () => {
    listDriverOffers.mockRejectedValue(new Error("broker down"));
    await expect(
      MobilityOfferService.getExclusiveOffer(DRIVER),
    ).rejects.toThrow("broker down");
  });

  it("getExclusiveOffer sem oferta continua null (vazio legitimo)", async () => {
    listDriverOffers.mockResolvedValue({ offers: [] });
    await expect(
      MobilityOfferService.getExclusiveOffer(DRIVER),
    ).resolves.toBeNull();
  });

  it("getExclusiveOffer sem contrato coarse e erro, nao vazio", async () => {
    listDriverOffers.mockResolvedValue({
      offers: [brokerRow({ location_precision: "exact" })],
    });
    await expect(
      MobilityOfferService.getExclusiveOffer(DRIVER),
    ).rejects.toThrow(/coarse location contract/);
  });

  it("getOpenBoardOffers propaga erro do broker em vez de []", async () => {
    listDriverOffers.mockRejectedValue(new Error("broker down"));
    await expect(
      MobilityOfferService.getOpenBoardOffers(DRIVER),
    ).rejects.toThrow("broker down");
  });

  it("getOpenBoardOffers sem ofertas continua [] (vazio legitimo)", async () => {
    listDriverOffers.mockResolvedValue({ offers: [] });
    await expect(
      MobilityOfferService.getOpenBoardOffers(DRIVER),
    ).resolves.toEqual([]);
  });

  it("getOpenBoardOffers com oferta sem coarse e erro, nao filtrado p/ vazio", async () => {
    listDriverOffers.mockResolvedValue({
      offers: [brokerRow({ location_precision: undefined })],
    });
    await expect(
      MobilityOfferService.getOpenBoardOffers(DRIVER),
    ).rejects.toThrow(/coarse location contract/);
  });

  it("getReservationOffers propaga erro do broker em vez de []", async () => {
    listDriverOffers.mockRejectedValue(new Error("broker down"));
    await expect(
      MobilityOfferService.getReservationOffers(DRIVER),
    ).rejects.toThrow("broker down");
  });
});

describe("aceite de oferta: sucesso so com ack consistente (onda 285B)", () => {
  it("ack success+accepted confirma o aceite", async () => {
    acceptRideAtomic.mockResolvedValue({ success: true, reason: "accepted" });
    const result = await MobilityOfferService.acceptOffer(
      "ride-1",
      DRIVER,
      "exclusive_offer",
    );
    expect(result.success).toBe(true);
    expect(result.reason).toBe("accepted");
  });

  it("ack contraditorio success+expired nao vira sucesso nem afirma recusa", async () => {
    acceptRideAtomic.mockResolvedValue({ success: true, reason: "expired" });
    const result = await MobilityOfferService.acceptOffer(
      "ride-1",
      DRIVER,
      "exclusive_offer",
    );
    expect(result.success).toBe(false);
    expect(result.reason).toBeUndefined();
    expect(result.error).toMatch(/Tente novamente/);
  });

  it("recusa sem detalhe ganha mensagem retryavel, sem reason inventado", async () => {
    acceptRideAtomic.mockResolvedValue({ success: false });
    const result = await MobilityOfferService.acceptOffer(
      "ride-1",
      DRIVER,
      "exclusive_offer",
    );
    expect(result.success).toBe(false);
    expect(result.reason).toBeUndefined();
    expect(result.error).toMatch(/Tente novamente/);
  });

  it("recusa provada do broker preserva o reason", async () => {
    acceptRideAtomic.mockResolvedValue({
      success: false,
      reason: "already_accepted",
    });
    const result = await MobilityOfferService.acceptOffer(
      "ride-1",
      DRIVER,
      "exclusive_offer",
    );
    expect(result.success).toBe(false);
    expect(result.reason).toBe("already_accepted");
  });
});

describe("consumidores expoem erro + retry (onda 285B)", () => {
  const read = (path: string) =>
    readFileSync(new URL(path, import.meta.url), "utf8");

  it("useDriverOffers seta erro na leitura e expoe retryLoadOffer", () => {
    const source = read(
      "../../../../modules/mobility/hooks/useDriverOffers.ts",
    );
    expect(source).toContain("retryLoadOffer");
    expect(source).toContain("isLoadingOffer");
    const loadCatch = source.slice(
      source.indexOf("Error loading ride offer"),
    );
    expect(loadCatch).toContain("setError(");
  });

  it("dashboard mostra o detalhe retryavel no aceite sem reason provado", () => {
    const source = read("../../hooks/useDriverDashboardBase.ts");
    expect(source).toContain("result.error ||");
    expect(source).toContain("Erro ao aceitar corrida. Tente novamente.");
  });
});
