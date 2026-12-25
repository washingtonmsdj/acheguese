import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const callRPC = vi.fn();
const getVisibleForEntity = vi.fn();

vi.mock("@/integrations/supabase", () => ({
  callRPC: (...args: unknown[]) => callRPC(...args),
}));

vi.mock("@/core/contact", () => ({
  EntityContactService: {
    getVisibleForEntity: (...args: unknown[]) => getVisibleForEntity(...args),
  },
}));

import { PublicSnapshotRpcService } from "../PublicSnapshotRpcService";

const PARAMS = {
  state: "ba",
  city: "salvador",
  territorySlug: "pituba",
  slug: "restaurante-central",
};

function promo(id: string, validFrom: string, validUntil: string) {
  return {
    id,
    business_id: "business-data-1",
    title: id,
    discount_type: "percentage",
    discount_value: 10,
    applicable_items: [],
    valid_from: validFrom,
    valid_until: validUntil,
    is_active: true,
  };
}

function payload(promotions: unknown[]) {
  const business = {
    id: "profile-1",
    profile_id: "profile-1",
    business_data_id: "business-data-1",
    name: "Restaurante Central",
  };
  return {
    identity: {
      profileId: "profile-1",
      businessId: "business-data-1",
      slug: "restaurante-central",
      canonicalBusinessUrl: "/ba/salvador/pituba/empresas/restaurante-central",
    },
    institutional: { name: "Restaurante Central", business },
    seo: { canonical: "/ba/salvador/pituba/gastronomia/restaurante-central" },
    gastronomy: {
      profile: { id: "gastro-1", business_id: "business-data-1" },
      business,
      menu: null,
      promotions,
    },
  };
}

describe("promocao publica so dentro da janela (onda 310A)", () => {
  beforeEach(() => {
    callRPC.mockReset();
    getVisibleForEntity.mockReset();
    getVisibleForEntity.mockResolvedValue({});
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-15T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("expirada, futura, invertida e data invalida nao viram promocao ativa", async () => {
    callRPC.mockResolvedValue({
      data: payload([
        promo("vigente", "2026-06-01T00:00:00.000Z", "2026-06-30T00:00:00.000Z"),
        promo("expirada", "2026-05-01T00:00:00.000Z", "2026-05-31T00:00:00.000Z"),
        promo("futura", "2026-07-01T00:00:00.000Z", "2026-07-31T00:00:00.000Z"),
        promo("invertida", "2026-06-30T00:00:00.000Z", "2026-06-01T00:00:00.000Z"),
        promo("data-invalida", "nao-e-data", "2026-06-30T00:00:00.000Z"),
      ]),
      error: null,
    });

    const snapshot =
      await PublicSnapshotRpcService.getGastronomySnapshotBySlug(PARAMS);

    expect(snapshot?.gastronomy.promotions.map((entry) => entry.id)).toEqual([
      "vigente",
    ]);
  });

  it("bordas da janela sao inclusivas, como no leitor SSOT", async () => {
    callRPC.mockResolvedValue({
      data: payload([
        promo("comeca-agora", "2026-06-15T12:00:00.000Z", "2026-06-30T00:00:00.000Z"),
        promo("termina-agora", "2026-06-01T00:00:00.000Z", "2026-06-15T12:00:00.000Z"),
      ]),
      error: null,
    });

    const snapshot =
      await PublicSnapshotRpcService.getGastronomySnapshotBySlug(PARAMS);

    expect(snapshot?.gastronomy.promotions.map((entry) => entry.id)).toEqual([
      "comeca-agora",
      "termina-agora",
    ]);
  });
});
