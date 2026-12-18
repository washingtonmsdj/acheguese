import { describe, expect, it } from "vitest";

import { ACTIVE_MODULES, getContextMessageFromPath } from "../modules";
import { PRODUCT_MODULE_REGISTRY } from "@/shared/config/productModuleRegistry";
import { PLATFORM_CAPABILITY_REGISTRY } from "@/shared/config/platformCapabilityRegistry";
import {
  getActivePlatformCapabilities,
  getActiveProductModules,
} from "@/shared/config/lifecycleRegistry";
import {
  isLaunchCommunityFeedChannelEnabled,
  isLaunchCommunityPostEnabled,
  isLaunchSurfaceEnabled,
} from "../launchScope";

describe("launchScope", () => {
  it("keeps the portal-served modules active and certified horizontal capabilities active", () => {
    expect(getActiveProductModules()).toEqual([
      "business",
      "gastronomy",
      "services",
      "events",
    ]);
    expect(getActivePlatformCapabilities()).toEqual(
      expect.arrayContaining([
        "auth",
        "profiles",
        "account",
        "territory",
        "location",
        "notifications",
        "central",
        "map",
        "nearby",
        "search",
        "messaging",
      ]),
    );

    expect(PLATFORM_CAPABILITY_REGISTRY.nearby).toEqual({
      status: "active",
      dependsOnCapabilities: ["map", "location"],
    });
    expect(PLATFORM_CAPABILITY_REGISTRY.notifications.status).toBe("active");
    expect(PLATFORM_CAPABILITY_REGISTRY.messaging.status).toBe("active");
    expect(PRODUCT_MODULE_REGISTRY.business.status).toBe("active");
    expect(PRODUCT_MODULE_REGISTRY.gastronomy.status).toBe("active");
    expect(PRODUCT_MODULE_REGISTRY.services.status).toBe("active");
    expect(PRODUCT_MODULE_REGISTRY.events.status).toBe("active");

    for (const enabled of [
      "home",
      "profiles",
      "business",
      "gastronomy",
      "services",
      "events",
      "communityEventsPreview",
      "map",
      "nearby",
      "search",
      "messaging",
    ] as const) {
      expect(isLaunchSurfaceEnabled(enabled)).toBe(true);
    }

    for (const paused of [
      "community",
      "billing",
      "classifieds",
      "touristPoints",
      "education",
      "jobs",
      "communication",
      "mobility",
      "coupons",
      "gamification",
      "publicAnalytics",
      "communityAlerts",
      "communityIssues",
      "communityLostFound",
      "communityCommunication",
      "familySafety",
    ] as const) {
      expect(isLaunchSurfaceEnabled(paused)).toBe(false);
    }
  });

  it("keeps presentation metadata aligned without duplicating lifecycle ownership", () => {
    const activeIds = ACTIVE_MODULES.map((module) => module.id);

    for (const activeId of [
      "business",
      "services",
      "community-events",
      "gastronomy",
      "map",
      "nearby",
      "search",
    ]) {
      expect(activeIds).toContain(activeId);
    }

    for (const pausedId of [
      "community-feed",
      "community-groups",
      "community-recommendations",
      "classifieds",
      "jobs",
      "touristPoints",
      "mobility",
      "education",
      "ranking",
      "community-alerts",
      "community-issues",
      "community-lost-found",
    ]) {
      expect(activeIds).not.toContain(pausedId);
    }
  });

  it("exposes territory context only for enabled territorial modules", () => {
    expect(getContextMessageFromPath("/ba/salvador/empresas")).toBe(
      "Exibindo empresas de",
    );
    expect(getContextMessageFromPath("/ba/salvador/mapa")).toBe("Mapa de");
    expect(getContextMessageFromPath("/perto-de-mim")).toBe("Perto de");
    expect(getContextMessageFromPath("/ba/salvador/busca")).toBe("Buscar em");
    expect(getContextMessageFromPath("/ba/salvador/servicos")).toBe(
      "Exibindo serviços de",
    );
    expect(getContextMessageFromPath("/ba/salvador/gastronomia")).toBe(
      "Gastronomia de",
    );

    expect(getContextMessageFromPath("/ba/salvador/classificados")).toBeNull();
    expect(getContextMessageFromPath("/ba/salvador/comunidade")).toBeNull();
  });

  it("fails closed for helpers owned by paused parent modules", () => {
    expect(isLaunchCommunityFeedChannelEnabled("geral")).toBe(false);
    expect(isLaunchCommunityFeedChannelEnabled("eventos")).toBe(false);
    expect(isLaunchCommunityPostEnabled({ content_intent: "duvida" })).toBe(false);
    expect(
      isLaunchCommunityPostEnabled({ distribution_channels: ["geral"] }),
    ).toBe(false);
  });

  it("aligns specialized verticals with the portal the owner shipped", () => {
    expect(isLaunchSurfaceEnabled("business")).toBe(true);
    expect(isLaunchSurfaceEnabled("gastronomy")).toBe(true);
    expect(isLaunchSurfaceEnabled("services")).toBe(true);
    expect(isLaunchSurfaceEnabled("events")).toBe(true);
    expect(isLaunchSurfaceEnabled("education")).toBe(false);
    expect(isLaunchSurfaceEnabled("jobs")).toBe(false);
  });
});
