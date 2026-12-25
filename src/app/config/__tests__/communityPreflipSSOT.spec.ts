import { describe, expect, it } from "vitest";

import { NAV_SECTIONS } from "@/app/components/navigation/navigation.config";
import { isLaunchSurfaceEnabled } from "../launchScope";
import { ACTIVE_MODULES } from "../modules";
import { PRODUCT_MODULE_REGISTRY } from "@/shared/config/productModuleRegistry";
import { getActiveSearchProviderBuckets } from "../searchProviderScope";

/**
 * Pacote pre-flip Comunidade (onda282): rotas/nav/busca derivam do registry
 * SSOT e o modulo pausado nao vaza para superficie viva. Este guard usa o
 * registry real (sem mock): se alguem flipar "community" sem o pacote de
 * reativacao, ou hardcodar uma superficie de comunidade, ele quebra.
 */
describe("community pre-flip SSOT (onda282)", () => {
  it("nao flipa o modulo: community e filhos seguem pausados no registry", () => {
    expect(PRODUCT_MODULE_REGISTRY.community.status).toBe("paused");
    for (const key of [
      "communityAlerts",
      "communityIssues",
      "communityLostFound",
      "communityCommunication",
      "communication",
    ] as const) {
      expect(PRODUCT_MODULE_REGISTRY[key].status, key).toBe("paused");
    }
    expect(isLaunchSurfaceEnabled("community")).toBe(false);
  });

  it("nav viva nao expoe destino de comunidade", () => {
    const items = NAV_SECTIONS.flatMap((section) => section.items);
    expect(items.some((item) => item.id === "neighborhood")).toBe(false);
    expect(
      items.some((item) => item.href.includes("/comunidade")),
    ).toBe(false);
  });

  it("busca viva nao consulta providers de comunidade/posts", () => {
    const buckets = getActiveSearchProviderBuckets();
    expect(buckets).not.toContain("communities");
    expect(buckets).not.toContain("posts");
  });

  it("catalogo de modulos ativos nao lista superficies de comunidade", () => {
    const slugs = ACTIVE_MODULES.map((module) => module.slug);
    for (const slug of [
      "comunidade",
      "alertas",
      "problemas",
      "grupos",
      "recomendacoes",
      "achados-perdidos",
    ]) {
      expect(slugs, slug).not.toContain(slug);
    }
  });
});
