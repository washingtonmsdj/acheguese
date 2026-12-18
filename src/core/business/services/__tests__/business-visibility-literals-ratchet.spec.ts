import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  PUBLIC_BUSINESS_ROLES,
  PUBLIC_BUSINESS_STATUS,
  isPublicBusinessRole,
} from "../../constants/businessVisibility";

/**
 * Ratchet onda 16 — literais de visibilidade pública de Business.
 *
 * A autoridade de visibilidade é o read model `public_business_search`
 * (sync + CHECK + RLS só projetam/leem `status = 'active'`, migration
 * 20260826003019) mais o SSOT do cliente em
 * `constants/businessVisibility.ts`. Os leitores públicos migrados não
 * podem voltar a repetir o literal `'active'` nem
 * `['standalone', 'branch']`: se a regra mudar, muda no SSOT (e na
 * migration do sync), não em 20+ sítios divergentes.
 *
 * Exceção declarada: `gastronomy_profiles.status` em
 * `gastronomy.queries.ts` é enum de outro domínio
 * (`gastronomy_status`), não visibilidade de Business — os 3 literais
 * restantes ali são dele e ficam travados neste número.
 */
const MIGRATED_READERS = [
  "src/core/business/services/business.queries.ts",
  "src/core/business/services/BusinessUrlService.ts",
  "src/core/business/services/BusinessMapQueryService.ts",
  "src/core/business/services/gastronomy.queries.ts",
  "src/core/education/services/education.queries.ts",
  // Onda 27 (Empresas B): leitores de pin de gastronomia do mapa eram os
  // unicos publicos fora do SSOT -- literal solto e sem filtro de papel
  // (brand_hub ativo virava pin). Migrados e travados aqui.
  "src/core/maps/services/MapGastronomyLayerRuntimeService.ts",
  "src/core/maps/services/MapLayerRuntimeService.ts",
] as const;

const ROLE_LITERAL = /\[\s*["']standalone["']\s*,\s*["']branch["']\s*\]/g;
const STATUS_LITERAL = /\.eq\(\s*["']status["']\s*,\s*["']active["']\s*\)/g;

const read = (path: string) => readFileSync(path, "utf8");
const count = (text: string, pattern: RegExp) =>
  [...text.matchAll(pattern)].length;

describe("SSOT de visibilidade pública de Business (onda 16)", () => {
  it("constantes carregam a regra do read model", () => {
    expect(PUBLIC_BUSINESS_STATUS).toBe("active");
    expect([...PUBLIC_BUSINESS_ROLES]).toEqual(["standalone", "branch"]);
    expect(isPublicBusinessRole("brand_hub")).toBe(false);
    expect(isPublicBusinessRole(null)).toBe(false);
  });

  it.each(MIGRATED_READERS)(
    "%s não repete o literal de papéis públicos",
    (path) => {
      expect(count(read(path), ROLE_LITERAL)).toBe(0);
    },
  );

  it.each(MIGRATED_READERS)(
    "%s filtra status pelo SSOT, sem literal solto",
    (path) => {
      const source = read(path);
      // gastronomy.queries: 3 literais são de gastronomy_profiles.status
      // (outro domínio); os de business_data já migraram.
      // MapGastronomy: 1 literal restante é gastronomy_profiles.status.
      const allowed = path.endsWith("gastronomy.queries.ts")
        ? 3
        : path.endsWith("MapGastronomyLayerRuntimeService.ts")
          ? 1
          : 0;
      expect(count(source, STATUS_LITERAL)).toBe(allowed);
      expect(source).toContain("PUBLIC_BUSINESS_STATUS");
      expect(source).toContain("PUBLIC_BUSINESS_ROLES");
    },
  );

  it("BusinessUrlService não compara status/papel por literal", () => {
    const source = read(
      "src/core/business/services/BusinessUrlService.ts",
    );
    expect(source).not.toMatch(/status\s*!==\s*["']active["']/);
    expect(source).toContain("isPublicBusinessRole(");
  });
});
