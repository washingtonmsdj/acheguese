// Onda 17 (Comunidade C): a taxonomy não pode voltar a declarar categoria
// de alerta. A fonte única é ALERT_CATEGORY_VALUES em
// core/community/alerts/domain/types (onda 16) + TTL/labels exaustivos em
// core/community/alerts/config/alertConfig. A enumeração que vivia aqui
// (security/traffic/weather/health/event/emergency/other) era morta —
// zero consumidores — e divergente, com os mesmos nomes exportados
// (AlertCategory/ALERT_CATEGORY_LABELS): importar daqui compilava e
// produzia categoria que o schema/serviço rejeitam ou rebaixam p/ fallback.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  CLASSIFIED_CATEGORIES,
  CLASSIFIED_CATEGORY_LABELS,
} from "./categories";

const SOURCE = fs.readFileSync(
  path.join(process.cwd(), "src/core/taxonomy/categories.ts"),
  "utf8",
);

describe("taxonomy sem enumeração de alerta (SSOT onda 16/17)", () => {
  it("não exporta ALERT_CATEGORIES/AlertCategory/labels/icons/validador mortos", () => {
    expect(SOURCE).not.toMatch(/export const ALERT_CATEGORIES\b/);
    expect(SOURCE).not.toMatch(/export type AlertCategory\b/);
    expect(SOURCE).not.toMatch(/export const ALERT_CATEGORY_LABELS\b/);
    expect(SOURCE).not.toMatch(/export const ALERT_CATEGORY_ICONS\b/);
    expect(SOURCE).not.toMatch(/export function isValidAlertCategory\b/);
  });

  it("cabeçalho não se declara SSOT de todas as categorias e aponta a fonte do alerta", () => {
    expect(SOURCE).not.toMatch(/SSOT para TODAS as categorias/);
    expect(SOURCE).not.toMatch(/ÚNICO lugar para definir categorias/);
    expect(SOURCE).toContain("core/community/alerts/domain/types");
  });

  it("superfície viva de classifieds (únicos importadores) fica intacta", () => {
    expect(Object.keys(CLASSIFIED_CATEGORY_LABELS).sort()).toEqual(
      Object.values(CLASSIFIED_CATEGORIES).sort(),
    );
    expect(CLASSIFIED_CATEGORIES.OTHER).toBe("outro");
    expect(CLASSIFIED_CATEGORY_LABELS.outro).toBe("Outro");
  });
});
