import { beforeEach, describe, expect, it, vi } from "vitest";

const { listDriverOffers } = vi.hoisted(() => ({
  listDriverOffers: vi.fn(),
}));

vi.mock("../MobilityRpcService", () => ({
  MobilityRpcService: { listDriverOffers, acceptRideAtomic: vi.fn() },
}));
vi.mock("../RideOperationalContextReadService", () => ({
  RideOperationalContextReadService: { getFailedDelivery: vi.fn() },
}));

import { FailedDeliveryHandoffService } from "../FailedDeliveryHandoffService";

const PROFILE = "driver-profile-1";
const future = () => new Date(Date.now() + 10 * 60_000).toISOString();
const past = () => new Date(Date.now() - 10 * 60_000).toISOString();

function handoffRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "ride-1",
    origin: "Centro",
    destination: "Pituba",
    origin_lat: -12.97,
    origin_lng: -38.51,
    destination_lat: -13.0,
    destination_lng: -38.46,
    location_precision: "coarse_2dp",
    suggested_price: 25.5,
    payment_method: "pix",
    created_at: past(),
    package_size: "medium",
    offer_kind: "failed_delivery_handoff",
    handoff_request_expires_at: future(),
    ...overrides,
  };
}

describe("FailedDeliveryHandoffService.listPending erro != vazio (onda301b)", () => {
  beforeEach(() => listDriverOffers.mockReset());

  it("payload sem a lista offers lanca, nao afirma 'sem handoff'", async () => {
    listDriverOffers.mockResolvedValue({ offers: null });
    await expect(
      FailedDeliveryHandoffService.listPending(PROFILE),
    ).rejects.toThrow(/fora do contrato/);
    listDriverOffers.mockResolvedValue(null);
    await expect(
      FailedDeliveryHandoffService.listPending(PROFILE),
    ).rejects.toThrow(/fora do contrato/);
  });

  it("handoff malformado lanca em vez de sumir em silencio", async () => {
    for (const row of [
      handoffRow({ location_precision: "exact" }),
      handoffRow({ origin_lat: 999 }),
      handoffRow({ destination_lng: null }),
      handoffRow({ handoff_request_expires_at: "nao-e-data" }),
      handoffRow({ handoff_request_expires_at: null }),
      handoffRow({ id: "  " }),
      handoffRow({ payment_method: "" }),
      handoffRow({ package_size: 42 }),
      handoffRow({ offer_kind: "outro_tipo" }),
      "linha-quebrada",
    ]) {
      listDriverOffers.mockResolvedValue({ offers: [row] });
      await expect(
        FailedDeliveryHandoffService.listPending(PROFILE),
      ).rejects.toThrow(/fora do contrato/);
    }
  });

  it("duplicata da mesma corrida lanca", async () => {
    listDriverOffers.mockResolvedValue({ offers: [handoffRow(), handoffRow()] });
    await expect(
      FailedDeliveryHandoffService.listPending(PROFILE),
    ).rejects.toThrow(/duplicada/);
  });

  it("perfil vazio e limite invalido lancam sem consultar o broker", async () => {
    await expect(FailedDeliveryHandoffService.listPending("  ")).rejects.toThrow(
      /obrigatorio/,
    );
    await expect(
      FailedDeliveryHandoffService.listPending(PROFILE, Number.NaN),
    ).rejects.toThrow(/invalido/);
    expect(listDriverOffers).not.toHaveBeenCalled();
  });

  it("vazio comprovado, oferta comum e expirada comprovada = []", async () => {
    listDriverOffers.mockResolvedValue({ offers: [] });
    await expect(FailedDeliveryHandoffService.listPending(PROFILE)).resolves.toEqual([]);
    listDriverOffers.mockResolvedValue({
      offers: [
        handoffRow({ offer_kind: undefined }),
        handoffRow({
          id: "ride-expirada",
          created_at: new Date(Date.now() - 20 * 60_000).toISOString(),
          handoff_request_expires_at: past(),
        }),
      ],
    });
    await expect(FailedDeliveryHandoffService.listPending(PROFILE)).resolves.toEqual([]);
  });

  it("handoff valido mapeia; dinheiro sujo continua ausencia (onda15)", async () => {
    listDriverOffers.mockResolvedValue({
      offers: [handoffRow({ suggested_price: -5 })],
    });
    const pending = await FailedDeliveryHandoffService.listPending(PROFILE);
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({
      rideId: "ride-1",
      origin: "Centro",
      destination: "Pituba",
      locationPrecision: "coarse_2dp",
      suggestedPrice: null,
      paymentMethod: "pix",
    });
  });
});
