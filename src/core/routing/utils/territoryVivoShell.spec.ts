import { describe, expect, it } from "vitest";

import { classifyTerritorialShellPath } from "./territoryVivoShell";

describe("territoryVivoShell", () => {
  it("separa portal, detalhe de empresa e módulo de cidade", () => {
    const portal = classifyTerritorialShellPath(
      "/ba/salvador/complexo-do-nordeste/empresas",
    );
    expect(portal.isTerritoryPortalModuleRoute).toBe(true);
    expect(portal.isTerritoryBusinessDetailRoute).toBe(false);

    const detail = classifyTerritorialShellPath(
      "/ba/salvador/complexo-do-nordeste/empresas/loja-x",
    );
    expect(detail.isTerritoryBusinessDetailRoute).toBe(true);
    expect(detail.isTerritoryPortalModuleRoute).toBe(false);

    for (const path of [
      "/ba/salvador/empresas",
      "/ba/salvador/empresas/categoria/pizza",
    ]) {
      const city = classifyTerritorialShellPath(path);
      expect(city.isCanonicalTerritorialModuleRoute).toBe(true);
      expect(city.isTerritoryPortalModuleRoute).toBe(false);
      expect(city.isTerritoryBusinessDetailRoute).toBe(false);
    }
  });

  it("reconhece a entrada da cidade e do território", () => {
    for (const path of ["/ba/salvador", "/ba/salvador/complexo-do-nordeste"]) {
      expect(classifyTerritorialShellPath(path).isBarePublicTerritorialRoute).toBe(
        true,
      );
    }
  });

  it("reconhece conta e perfil público", () => {
    for (const path of ["/conta", "/conta/seguranca", "/conta/editar/perfil-1"]) {
      expect(classifyTerritorialShellPath(path).isAccountRoute).toBe(true);
    }
    expect(
      classifyTerritorialShellPath("/u/maria").isPublicPersonalProfileRoute,
    ).toBe(true);
    expect(
      classifyTerritorialShellPath("/u/maria/extra").isPublicPersonalProfileRoute,
    ).toBe(false);
  });
});
