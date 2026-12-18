import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { BusinessModulesSection } from "../BusinessModulesSection";
import type { ProfileBusinessModuleSnapshot } from "@/core/profiles/services/ProfileBusinessTypes";

function snapshot(
  overrides: Partial<ProfileBusinessModuleSnapshot> = {},
): ProfileBusinessModuleSnapshot {
  return {
    businessId: "profile-biz-1",
    businessDataId: "business-data-1",
    name: "Cafe Central",
    verified: false,
    isPremium: false,
    publicUrl: "/ba/salvador/rio-vermelho/cafe-central",
    // Sem entitlement premium, shareUrl e a URL canonica (contrato do produtor).
    shareUrl: "/ba/salvador/rio-vermelho/cafe-central",
    dashboardUrl: "/central/empresas/profile-biz-1",
    editUrl: "/central/empresas/profile-biz-1/editar",
    subscription: {
      planTier: "free",
      status: "active",
      currentPeriodEnd: null,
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
    },
    gastronomy: {
      eligible: false,
      active: false,
      status: "not_applicable",
      cuisineType: null,
      deliveryEnabled: false,
      dineInEnabled: false,
      takeoutEnabled: false,
    },
    qrCode: { hasActive: false, styleVariant: null, destinationVariant: null, managementUrl: "/central/empresas/profile-biz-1" },
    ...overrides,
  };
}

function renderSection(business: ProfileBusinessModuleSnapshot) {
  return render(
    <BusinessModulesSection
      businessModules={[business]}
      billingEnabled={false}
      showOnboarding={false}
      onCreateBusiness={vi.fn()}
      onNavigate={vi.fn()}
      onCopy={vi.fn()}
    />,
  );
}

describe("BusinessModulesSection public URL honesty (onda295a)", () => {
  it("nao rotula a URL canonica como mini-site sem entitlement premium", () => {
    renderSection(snapshot());
    expect(screen.getByRole("button", { name: "Ver página pública" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Ver mini-site" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copiar link" })).toBeVisible();
  });

  it("mostra mini-site apenas com entitlement e shareUrl premium", () => {
    const base = snapshot({ shareUrl: "/p/cafe-central" });
    renderSection({
      ...base,
      subscription: { ...base.subscription, canUseShortPremiumLink: true },
    });
    expect(screen.getByRole("button", { name: "Ver mini-site" })).toBeVisible();
  });

  it("sem URL publica provada nao oferece pagina publica, mini-site nem copiar link", () => {
    renderSection(snapshot({ publicUrl: undefined, shareUrl: undefined }));
    expect(screen.queryByRole("button", { name: "Ver página pública" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ver mini-site" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Copiar link" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Gerenciar empresa" })).toBeVisible();
  });
});
