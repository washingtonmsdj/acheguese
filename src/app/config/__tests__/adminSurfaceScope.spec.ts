import { describe, expect, it } from "vitest";
import {
  ADMIN_NAV_SECTIONS,
  resolveAdminNavPath,
} from "@/modules/admin/config/adminNavigation.config";
import {
  ADMIN_PANEL_SCOPE,
  filterAdminNavigationSections,
  isAdminPanelEnabled,
  isAdminSurfaceEnabled,
  type AdminPanelKey,
} from "@/shared/config/adminSurfaceScope";

describe("adminSurfaceScope", () => {
  it("inherits product and capability lifecycle for admin surfaces", () => {
    expect(isAdminSurfaceEnabled("dashboard")).toBe(true);
    expect(isAdminSurfaceEnabled("empresas")).toBe(true);
    expect(isAdminSurfaceEnabled("mapa")).toBe(true);
    expect(isAdminSurfaceEnabled("notifications")).toBe(true);

    expect(isAdminSurfaceEnabled("gastronomia")).toBe(true);
    expect(isAdminSurfaceEnabled("services")).toBe(true);
    expect(isAdminSurfaceEnabled("classificados")).toBe(false);
    expect(isAdminSurfaceEnabled("vagas")).toBe(false);
    expect(isAdminSurfaceEnabled("eventos")).toBe(true);
    expect(isAdminSurfaceEnabled("motoristas")).toBe(false);
    expect(isAdminSurfaceEnabled("pontos-turisticos")).toBe(false);
    expect(isAdminSurfaceEnabled("assinaturas")).toBe(false);
  });

  it("keeps the uncertified admin messaging console paused independently", () => {
    expect(isAdminSurfaceEnabled("mensagens")).toBe(false);
  });

  it("filters the full navigation inventory without a second paused list", () => {
    const visibleIds = filterAdminNavigationSections(ADMIN_NAV_SECTIONS)
      .flatMap((section) => section.items)
      .map((item) => item.id);

    expect(visibleIds).toContain("dashboard");
    expect(visibleIds).toContain("empresas");
    expect(visibleIds).toContain("mapa");
    expect(visibleIds).toContain("notifications");
    expect(visibleIds).toContain("gastronomia");
    expect(visibleIds).toContain("services");
    expect(visibleIds).toContain("eventos");
    expect(visibleIds).toContain("locations");
    expect(visibleIds).not.toContain("configuracoes");
    expect(visibleIds).not.toContain("motoboy-operacoes");

    for (const pausedId of [
      "classificados",
      "vagas",
      "motoristas",
      "reports-passageiros",
      "pontos-embarque",
      "analytics-mobilidade",
      "pricing",
      "cupons",
      "promocoes",
      "assinaturas",
      "community-alerts",
      "community-issues",
      "community-interest",
      "comunicacao",
      "mensagens",
      "analytics",
      "pontos-turisticos",
    ]) {
      expect(visibleIds).not.toContain(pausedId);
    }
  });

  it("gates embedded panels of paused modules inside live aggregator surfaces", () => {
    // operacoes/moderacao são platform (vivas), mas os painéis de
    // Mobilidade/Comunidade herdam o lifecycle pausado dos módulos donos.
    expect(isAdminSurfaceEnabled("operacoes")).toBe(true);
    expect(isAdminSurfaceEnabled("moderacao")).toBe(true);

    expect(isAdminPanelEnabled("operacoes.mobility-rollout")).toBe(false);
    expect(isAdminPanelEnabled("moderacao.community-rpc")).toBe(false);
    expect(isAdminPanelEnabled("moderacao.community-content")).toBe(false);

    expect(isAdminPanelEnabled("operacoes.diagnostics")).toBe(true);
    expect(isAdminPanelEnabled("moderacao.federated")).toBe(true);
    expect(isAdminPanelEnabled("moderacao.trust")).toBe(true);
    expect(isAdminPanelEnabled("moderacao.trust-log")).toBe(true);
  });

  it("fails closed on an unknown admin panel key", () => {
    expect(() =>
      isAdminPanelEnabled("operacoes.inexistente" as AdminPanelKey),
    ).toThrow(/ADMIN_PANEL_SCOPE/);
    expect(Object.keys(ADMIN_PANEL_SCOPE)).toHaveLength(7);
  });

  it("resolves internal admin links from the navigation SSOT only", () => {
    expect(resolveAdminNavPath("locations")).toBe("/admin/locations");
    expect(resolveAdminNavPath("motoboy-operacoes")).toBe(
      "/admin/motoboy-operacoes",
    );
    // Superfície duplicada removida: sem nav, sem rota, sem alias.
    expect(() => resolveAdminNavPath("configuracoes")).toThrow(
      /ADMIN_NAV_SECTIONS/,
    );
  });
});
