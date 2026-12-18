import { describe, expect, it, vi } from "vitest";

import { buildBusinessModuleSnapshot } from "../profile.workspace.business-modules";
import { mapBusinessRecords } from "../profile.service.rules";

const entitlements = {
  canUsePremiumPublicPage: false,
  canUseShortPremiumLink: true,
  canUseCustomQRCode: false,
  canReceiveInternalOrders: false,
  canUseOrdersPanel: false,
  canUseMotoboyNetwork: false,
  canRequestDelivery: false,
  canTrackDelivery: false,
  canConfigureDeliveryArea: false,
  canSetDeliveryFees: false,
  canUseOwnDelivery: false,
};

function snapshotFor(status: string | null | undefined) {
  const getCanonicalUrl = vi.fn(async () => "/rio-vermelho/cafe-central");
  const getShareUrl = vi.fn(() => "/p/cafe-central");
  return buildBusinessModuleSnapshot({
    business: {
      id: "profile-biz-1",
      business_data_id: "business-data-1",
      name: "Cafe Central",
      slug: "cafe-central",
      geographic_path: "/br/ba/salvador/rio-vermelho",
      status,
    },
    planTier: "free",
    subscription: null,
    entitlements,
    gastronomyEligible: false,
    gastronomyProfile: null,
    qrCode: null,
    getCanonicalUrl,
    getShareUrl,
  }).then((snapshot) => ({ snapshot, getCanonicalUrl, getShareUrl }));
}

describe("onda336a: URL pública em Minhas empresas só com empresa ativa", () => {
  it("ativa provada mantém página pública e link de compartilhamento", async () => {
    const { snapshot } = await snapshotFor("active");
    expect(snapshot.publicUrl).toBe("/rio-vermelho/cafe-central");
    expect(snapshot.shareUrl).toBe("/p/cafe-central");
    expect(snapshot.status).toBe("active");
  });

  it.each(["pending", "suspended", "inactive", "deleted"])(
    "%s não ganha página pública, mini-site nem link copiável",
    async (status) => {
      const { snapshot, getCanonicalUrl, getShareUrl } = await snapshotFor(status);
      expect(snapshot.publicUrl).toBeUndefined();
      expect(snapshot.shareUrl).toBeUndefined();
      expect(snapshot.status).toBe(status);
      expect(getCanonicalUrl).not.toHaveBeenCalled();
      expect(getShareUrl).not.toHaveBeenCalled();
    },
  );

  it.each([null, undefined, ""])(
    "status ausente (%s) é fail-closed, nunca ativo inventado",
    async (status) => {
      const { snapshot } = await snapshotFor(status);
      expect(snapshot.publicUrl).toBeUndefined();
      expect(snapshot.shareUrl).toBeUndefined();
    },
  );

  it("mapper preserva o status lido em vez de descartá-lo", () => {
    const [mapped] = mapBusinessRecords([
      {
        id: "business-data-1",
        profile_id: "profile-biz-1",
        business_name: "Cafe Central",
        slug: "cafe-central",
        status: "suspended",
      },
    ]);
    expect(mapped.status).toBe("suspended");
  });
});
