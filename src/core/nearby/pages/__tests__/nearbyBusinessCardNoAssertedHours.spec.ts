import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const currentDir = resolve(fileURLToPath(import.meta.url), "..");
const repoRoot = resolve(currentDir, "../../../../..");

function readProjectFile(path: string): string {
  return readFileSync(resolve(repoRoot, path), "utf8");
}

/**
 * O card do Nearby não carrega horário (NearbyBusiness não tem campo de
 * horário/status e o adapter não busca opening_hours). Sem fonte, a tela
 * não afirma status: nada de "Horário não informado"/"Aberto agora"/
 * "Fechado agora" como literal fixo. Se um dia o status entrar, ele tem
 * de derivar do SSOT getOpeningStatus — e este guard é atualizado junto.
 */
describe("nearby business card does not assert opening hours without data", () => {
  it("NearbyPage.tsx has no hardcoded opening-status text", () => {
    const source = readProjectFile("src/core/nearby/pages/NearbyPage.tsx");

    expect(source).toContain("getOpeningStatus(business.openingHours)");
    expect(source).not.toContain("Horário não informado");
    expect(source).not.toContain("Aberto agora");
    expect(source).not.toContain("Fechado agora");
  });

  it("NearbyPage.css has no dead business-status rules", () => {
    const source = readProjectFile("src/core/nearby/pages/NearbyPage.css");

    expect(source).not.toContain("nb-business-status");
  });
});
