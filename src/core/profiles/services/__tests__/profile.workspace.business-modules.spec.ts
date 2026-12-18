import { describe, expect, it, vi } from "vitest";

import { buildBusinessModuleSnapshot } from "../profile.workspace.business-modules";

const entitlementDefaults = {
  canUsePremiumPublicPage: false,
  canUseShortPremiumLink: false,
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

const business = {
  id: "profile-biz-1",
  business_data_id: "business-data-1",
  name: "Cafe Central",
  category: "restaurante",
  is_premium: true,
  slug: "cafe-central",
  geographic_path: "/br/ba/salvador/rio-vermelho",
  status: "active",
};

describe("buildBusinessModuleSnapshot", () => {
  it("usa a URL publica resolvida como publicUrl e shareUrl sem entitlement premium", async () => {
    const getCanonicalUrl = vi.fn(async () => "/rio-vermelho/cafe-central");
    const getShareUrl = vi.fn(() => "/p/cafe-central");

    const snapshot = await buildBusinessModuleSnapshot({
      business,
      planTier: "free",
      subscription: null,
      entitlements: entitlementDefaults,
      gastronomyEligible: true,
      gastronomyProfile: null,
      qrCode: null,
      getCanonicalUrl,
      getShareUrl,
    });

    expect(snapshot.businessId).toBe("profile-biz-1");
    expect(snapshot.businessDataId).toBe("business-data-1");
    expect(snapshot.publicUrl).toBe("/rio-vermelho/cafe-central");
    expect(snapshot.shareUrl).toBe("/rio-vermelho/cafe-central");
    expect(getCanonicalUrl).toHaveBeenCalledWith({
      id: "profile-biz-1",
      slug: "cafe-central",
      is_premium: true,
      geographic_path: "/br/ba/salvador/rio-vermelho",
    });
    expect(getShareUrl).not.toHaveBeenCalled();
  });

  it("preserva entitlements e URLs factuais sem aplicar lifecycle de produto no core", async () => {
    const getCanonicalUrl = vi.fn(async () => "/rio-vermelho/cafe-central");
    const getShareUrl = vi.fn(() => "/p/cafe-central");

    const snapshot = await buildBusinessModuleSnapshot({
      business,
      planTier: "premium",
      subscription: null,
      entitlements: {
        ...entitlementDefaults,
        canUseMotoboyNetwork: true,
        canRequestDelivery: true,
        canTrackDelivery: true,
      },
      gastronomyEligible: true,
      gastronomyProfile: {
        cuisine_type: "brasileira",
        delivery_enabled: true,
      },
      qrCode: null,
      getCanonicalUrl,
      getShareUrl,
    });

    expect(snapshot.subscription.canUseMotoboyNetwork).toBe(true);
    expect(snapshot.subscription.canRequestDelivery).toBe(true);
    expect(snapshot.subscription.canTrackDelivery).toBe(true);
    expect(snapshot.gastronomy.deliveriesUrl).toBeDefined();
    expect(snapshot.gastronomy.analyticsUrl).toBeDefined();
  });

  it("usa /p/:slug como shareUrl apenas quando o entitlement permitir", async () => {
    const getCanonicalUrl = vi.fn(async () => "/rio-vermelho/cafe-central");
    const getShareUrl = vi.fn(() => "/p/cafe-central");

    const snapshot = await buildBusinessModuleSnapshot({
      business,
      planTier: "premium",
      subscription: null,
      entitlements: {
        ...entitlementDefaults,
        canUseShortPremiumLink: true,
      },
      gastronomyEligible: true,
      gastronomyProfile: null,
      qrCode: null,
      getCanonicalUrl,
      getShareUrl,
    });

    expect(snapshot.publicUrl).toBe("/rio-vermelho/cafe-central");
    expect(snapshot.shareUrl).toBe("/p/cafe-central");
  });

  it.each(["pending", "suspended", "inactive", undefined])(
    "nao publica URL publica/share sem status active provado (%s)",
    async (status) => {
      const getCanonicalUrl = vi.fn(async () => "/rio-vermelho/cafe-central");
      const getShareUrl = vi.fn(() => "/p/cafe-central");
      const snapshot = await buildBusinessModuleSnapshot({
        business: { ...business, status },
        planTier: "premium",
        subscription: null,
        entitlements: { ...entitlementDefaults, canUseShortPremiumLink: true },
        gastronomyEligible: false,
        gastronomyProfile: null,
        qrCode: null,
        getCanonicalUrl,
        getShareUrl,
      });
      expect(snapshot.publicUrl).toBeUndefined();
      expect(snapshot.shareUrl).toBeUndefined();
      expect(getCanonicalUrl).not.toHaveBeenCalled();
      expect(getShareUrl).not.toHaveBeenCalled();
      expect(snapshot.dashboardUrl).toBeDefined();
    },
  );
});
