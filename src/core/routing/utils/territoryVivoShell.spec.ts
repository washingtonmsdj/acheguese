import { describe, expect, it } from "vitest";

import {
  classifyTerritorialShellPath,
  territorialTransientOwnsMainLandmark,
} from "./territoryVivoShell";

describe("territoryVivoShell", () => {
  it("modulo territorial de cidade e escopo usa TerritoryVivo", () => {
    for (const path of [
      "/ba/salvador/empresas",
      "/ba/salvador/mapa",
      "/ba/salvador/busca",
      "/ba/salvador/empresas/categoria/pizza",
      "/ba/salvador/complexo-do-nordeste/empresas/categoria/pizza",
    ]) {
      expect(classifyTerritorialShellPath(path).usesTerritoryVivoShell).toBe(
        true,
      );
      expect(territorialTransientOwnsMainLandmark(path)).toBe(true);
    }
  });

  it("portal e detalhe de empresa ficam fora do TerritoryVivo", () => {
    const portal = classifyTerritorialShellPath(
      "/ba/salvador/complexo-do-nordeste/empresas",
    );
    expect(portal.isTerritoryPortalModuleRoute).toBe(true);
    expect(portal.usesTerritoryVivoShell).toBe(false);
    // Portal: wrapper e div sem marco, transitorio declara o main.
    expect(
      territorialTransientOwnsMainLandmark(
        "/ba/salvador/complexo-do-nordeste/empresas",
      ),
    ).toBe(true);

    const detail = classifyTerritorialShellPath(
      "/ba/salvador/complexo-do-nordeste/empresas/loja-x",
    );
    expect(detail.isTerritoryBusinessDetailRoute).toBe(true);
    expect(detail.usesTerritoryVivoShell).toBe(false);
  });

  it("rota bare: wrapper ja e main, transitorio nao declara outro", () => {
    for (const path of ["/ba/salvador", "/ba/salvador/complexo-do-nordeste"]) {
      const classification = classifyTerritorialShellPath(path);
      expect(classification.isBarePublicTerritorialRoute).toBe(true);
      expect(classification.usesTerritoryVivoShell).toBe(false);
      expect(territorialTransientOwnsMainLandmark(path)).toBe(false);
    }
  });

  it("conta e perfil publico usam TerritoryVivo", () => {
    for (const path of [
      "/conta",
      "/conta/seguranca",
      "/conta/editar/perfil-1",
      "/u/maria",
    ]) {
      expect(classifyTerritorialShellPath(path).usesTerritoryVivoShell).toBe(
        true,
      );
    }
    expect(
      classifyTerritorialShellPath("/u/maria/extra").usesTerritoryVivoShell,
    ).toBe(false);
  });

  it("superficies standalone nao usam TerritoryVivo", () => {
    for (const path of ["/", "/empresas", "/empresas/cadastrar", "/busca"]) {
      expect(classifyTerritorialShellPath(path).usesTerritoryVivoShell).toBe(
        false,
      );
    }
  });
});
