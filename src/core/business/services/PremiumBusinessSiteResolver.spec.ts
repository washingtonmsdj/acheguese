import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  resolveByPremiumSlug: vi.fn(),
  resolveBySlug: vi.fn(),
  getCanonicalUrl: vi.fn(),
}));

vi.mock("@/core/business/services/BusinessUrlService", () => ({
  BusinessUrlService: mocks,
}));

import { PremiumBusinessSiteResolver } from "./PremiumBusinessSiteResolver";

const premiumContext = {
  id: "business-1",
  slug: "padaria-x",
  is_premium: true,
  geographic_path: "/br/ba/salvador/pituba",
};

describe("PremiumBusinessSiteResolver: erro não é link inexistente", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getCanonicalUrl.mockReturnValue(
      "/ba/salvador/pituba/empresas/padaria-x",
    );
  });

  it("resolve empresa premium com território válido", async () => {
    mocks.resolveByPremiumSlug.mockResolvedValue(premiumContext);
    await expect(
      PremiumBusinessSiteResolver.resolve("padaria-x"),
    ).resolves.toMatchObject({
      premiumSlug: "padaria-x",
      profileId: "business-1",
      territoryRoute: {
        state: "ba",
        city: "salvador",
        territorySlug: "pituba",
        businessSlug: "padaria-x",
      },
    });
    expect(mocks.resolveBySlug).not.toHaveBeenCalled();
  });

  it("erro de consulta propaga (nunca vira null/404)", async () => {
    const failure = new Error("backend unavailable");
    mocks.resolveByPremiumSlug.mockRejectedValue(failure);
    await expect(PremiumBusinessSiteResolver.resolve("padaria-x")).rejects.toBe(
      failure,
    );

    mocks.resolveByPremiumSlug.mockResolvedValue(null);
    mocks.resolveBySlug.mockRejectedValue(failure);
    await expect(PremiumBusinessSiteResolver.resolve("padaria-x")).rejects.toBe(
      failure,
    );
  });

  it("não-encontrado provado e não-premium continuam null", async () => {
    mocks.resolveByPremiumSlug.mockResolvedValue(null);
    mocks.resolveBySlug.mockResolvedValue(null);
    await expect(
      PremiumBusinessSiteResolver.resolve("inexistente"),
    ).resolves.toBeNull();

    mocks.resolveBySlug.mockResolvedValue({
      ...premiumContext,
      is_premium: false,
    });
    await expect(
      PremiumBusinessSiteResolver.resolve("padaria-x"),
    ).resolves.toBeNull();
  });

  it("território malformado de empresa premium é erro, não 404", async () => {
    for (const geographic_path of ["/br/ba/salvador", "/br/ba/salvador/pituba/extra", ""]) {
      mocks.resolveByPremiumSlug.mockResolvedValue({
        ...premiumContext,
        geographic_path,
      });
      await expect(
        PremiumBusinessSiteResolver.resolve("padaria-x"),
      ).rejects.toThrow("Não foi possível carregar a empresa premium.");
    }
  });
});
