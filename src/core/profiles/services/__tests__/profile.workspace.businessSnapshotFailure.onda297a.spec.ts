import { describe, expect, it, vi } from "vitest";

vi.mock("@/core/verification/services/VerificationService", () => ({
  VerificationService: { getVerification: vi.fn().mockResolvedValue(null) },
}));

vi.mock("@/core/notifications/services", () => ({
  notificationService: {
    getStats: vi.fn().mockResolvedValue(null),
    fetchNotifications: vi.fn().mockResolvedValue([]),
  },
}));

import { buildBusinessModuleSnapshot } from "../profile.workspace.business-modules";
import { getPrivateWorkspaceAggregate } from "../profile.workspace.aggregate";

const entitlements = {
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
  slug: "cafe-central",
  geographic_path: "/br/ba/salvador",
};

describe("onda297a: falha de URL publica nao apaga a empresa da Central", () => {
  it("canonical invalida degrada so a URL publica; gestao continua acessivel", async () => {
    const snapshot = await buildBusinessModuleSnapshot({
      business,
      planTier: "free",
      subscription: null,
      entitlements,
      gastronomyEligible: false,
      gastronomyProfile: null,
      qrCode: null,
      getCanonicalUrl: () => {
        throw new Error("geographic_path invalido");
      },
      getShareUrl: () => "/p/cafe-central",
    });

    expect(snapshot.businessId).toBe("profile-biz-1");
    expect(snapshot.name).toBe("Cafe Central");
    expect(snapshot.publicUrl).toBeUndefined();
    expect(snapshot.shareUrl).toBeUndefined();
    expect(snapshot.dashboardUrl).toContain("profile-biz-1");
    expect(snapshot.editUrl).toContain("profile-biz-1");
  });

  it("share premium invalida recai na URL canonica provada, sem sumir", async () => {
    const snapshot = await buildBusinessModuleSnapshot({
      business: { ...business, geographic_path: "/br/ba/salvador/rio-vermelho" },
      planTier: "premium",
      subscription: null,
      entitlements: { ...entitlements, canUseShortPremiumLink: true },
      gastronomyEligible: false,
      gastronomyProfile: null,
      qrCode: null,
      getCanonicalUrl: () => "/rio-vermelho/cafe-central",
      getShareUrl: () => {
        throw new Error("geographic_path invalido");
      },
    });

    expect(snapshot.publicUrl).toBe("/rio-vermelho/cafe-central");
    expect(snapshot.shareUrl).toBe("/rio-vermelho/cafe-central");
  });

  it("aggregate mantem empresa com geographic_path malformado (nao vira Central vazia)", async () => {
    const profile = {
      id: "profile-1",
      user_id: "user-1",
      profile_type: "personal",
      name: "Perfil Teste",
      display_name: "Perfil Teste",
      username: "teste",
      city: "Salvador",
      verified: false,
      reputation: 0,
      is_active: true,
      created_at: "2026-10-07T00:00:00Z",
      updated_at: "2026-10-07T00:00:00Z",
    };
    const deps = {
      userId: "user-1",
      getActiveProfile: vi.fn().mockResolvedValue(profile),
      getProfileContext: vi.fn().mockResolvedValue({
        id: "profile-1",
        name: "Perfil Teste",
        displayName: "Perfil Teste",
        username: "teste",
        status: { isActive: true, isBlocked: false, isSuspended: false },
        permissions: {
          canPost: false,
          canComment: false,
          canMessage: false,
          canCreateBusiness: false,
          canModerate: false,
        },
        plan: { type: "basic", isPremium: false },
        reputation: { level: 1, score: 0 },
        verified: false,
      }),
      getProfilesByUserId: vi.fn().mockResolvedValue([profile]),
      getUserRoles: vi.fn().mockResolvedValue([]),
      getUserLikesCount: vi.fn().mockResolvedValue(0),
      getUserBusinessesByProfiles: vi.fn().mockResolvedValue([
        {
          id: "business-data-1",
          profile_id: "profile-biz-1",
          business_name: "Cafe Central",
          category: "restaurante",
          slug: "cafe-central",
          geographic_path: "/br/ba/salvador",
          is_premium: false,
        },
      ]),
      getTerritoryLabel: vi.fn().mockResolvedValue(null),
      resolvePermissions: () => ({
        canPost: false,
        canComment: false,
        canMessage: false,
        canCreateBusiness: false,
        canModerate: false,
      }),
    };

    const workspace = await getPrivateWorkspaceAggregate(
      deps as unknown as Parameters<typeof getPrivateWorkspaceAggregate>[0],
    );

    expect(workspace.businessModules).toHaveLength(1);
    expect(workspace.businessModules[0].name).toBe("Cafe Central");
    expect(workspace.businessModules[0].publicUrl).toBeUndefined();
    expect(workspace.businessModules[0].dashboardUrl).toContain("profile-biz-1");
    expect(workspace.stats.businesses).toBe(1);
  });
});
