import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

/**
 * Onda 19 (Empresas A) — legadas mortas removidas, homônimas vivas intactas.
 *
 * `getBusinesses`/`getRecentBusinesses` de `business.queries.ts` eram
 * exports mortos: nenhum caller em `src/`, fora dos re-exports da fachada
 * (medido nas ondas 12 e 19). Eram uma segunda autoridade de leitura
 * pública (query paralela em `business_data`, sem teto de página) ao lado
 * da canônica `getBusinessesList` sobre `public_business_search` — SSOT
 * pede uma só.
 *
 * As homônimas da fachada `BusinessService` estão VIVAS (landing e
 * AdminStats) e já delegam para `getBusinessesList`; este guard trava os
 * dois lados para a remoção não ser confundida com elas nem revertida
 * recriando a query paralela.
 */
const queries = readFileSync(
  "src/core/business/services/business.queries.ts",
  "utf8",
);
const facade = readFileSync(
  "src/core/business/services/BusinessService.ts",
  "utf8",
);

describe("legadas mortas de business.queries removidas (onda 19)", () => {
  it("business.queries não define mais getBusinesses/getRecentBusinesses", () => {
    expect(queries).not.toMatch(/export async function getBusinesses\(/);
    expect(queries).not.toMatch(/export async function getRecentBusinesses\(/);
  });

  it("fachada não importa nem delega para as legadas removidas", () => {
    expect(facade).not.toContain("BusinessQueries.getBusinesses(");
    expect(facade).not.toContain("BusinessQueries.getRecentBusinesses");
  });

  it("homônimas vivas da fachada seguem delegando para getBusinessesList", () => {
    expect(facade).toContain("static getBusinesses = getBusinesses;");
    expect(facade).toContain("static async getRecentBusinesses(");
    expect(facade).toContain("BusinessQueries.getBusinessesList({");
  });
});
