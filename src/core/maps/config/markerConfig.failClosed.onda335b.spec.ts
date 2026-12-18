import { describe, expect, it } from "vitest";

import {
  MARKER_TYPE_CONFIG,
  getLayerConfig,
  getMarkerConfig,
} from "./markerConfig";
import type { MapEntityType, MapLayerKey } from "../types/core";

const asEntity = (value: unknown) => value as MapEntityType;
const asLayer = (value: unknown) => value as MapLayerKey;

describe("markerConfig fail-closed (onda 335B)", () => {
  it("tipo desconhecido nunca vira Negócio", () => {
    for (const bad of ["cluster", "inventado", "", "toString", "__proto__", null, undefined, 42]) {
      const cfg = getMarkerConfig(asEntity(bad));
      expect(cfg.label).toBe("Tipo desconhecido");
      expect(cfg.abbr).toBe("?");
      expect(cfg).not.toBe(MARKER_TYPE_CONFIG.business);
    }
  });

  it("camadas legítimas sem entidade têm config própria, não slug cru", () => {
    expect(getLayerConfig("boundaries").label).toBe("Limites territoriais");
    expect(getLayerConfig("service_areas").label).toBe("Áreas de atendimento");
    expect(getLayerConfig("boundaries").abbr).not.toBe("?");
    expect(getLayerConfig("service_areas").abbr).not.toBe("?");
  });

  it("chave de camada desconhecida nunca é ecoada como label", () => {
    for (const bad of ["inventada", "", "toString", "__proto__", null, undefined, 42]) {
      const cfg = getLayerConfig(asLayer(bad));
      expect(cfg.label).toBe("Camada desconhecida");
      expect(cfg.abbr).toBe("?");
    }
  });

  it("todas as camadas do contrato têm label humano", () => {
    const keys: MapLayerKey[] = [
      "businesses", "gastronomy", "services", "classifieds", "events",
      "alerts", "professionals", "tourist_points", "mobility",
      "user_location", "service_areas", "boundaries",
    ];
    for (const key of keys) {
      const cfg = getLayerConfig(key);
      expect(cfg.label).not.toBe(key);
      expect(cfg.label.trim().length).toBeGreaterThan(0);
      expect(cfg.color).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it("SSOT é imutável: mutação do retorno não polui próximas leituras", () => {
    const cfg = getMarkerConfig("alert") as { label: string; color: string };
    expect(Object.isFrozen(cfg)).toBe(true);
    expect(Object.isFrozen(MARKER_TYPE_CONFIG)).toBe(true);
    expect(() => {
      cfg.label = "Negócio";
    }).toThrow();
    expect(getMarkerConfig("alert").label).toBe("Alerta");
    expect(Object.isFrozen(getLayerConfig("gastronomy"))).toBe(true);
    expect(Object.isFrozen(getLayerConfig("boundaries"))).toBe(true);
  });

  it("tipos e camadas conhecidos seguem intactos", () => {
    expect(getMarkerConfig("business").label).toBe("Negócio");
    expect(getMarkerConfig("user_location").label).toBe("Você");
    expect(getLayerConfig("gastronomy").label).toBe("Gastronomia");
    expect(getLayerConfig("gastronomy").color).toBe("#dc2626");
    expect(getLayerConfig("mobility").label).toBe("Motorista");
  });
});
