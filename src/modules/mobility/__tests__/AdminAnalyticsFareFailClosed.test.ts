import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

// Pagamentos onda 12: analytics do admin somava final_price cru
// (negativo/NaN/>2 casas entrava no total; legado actual_fare nem era
// buscado em getRideStats). Tudo passa pelo SSOT fareMoney.
describe("admin analytics fare fail-closed (onda 12)", () => {
  it("useAdminMobilityAnalytics resolve pelo SSOT", () => {
    const src = read(
      "src/modules/admin/pages/mobility-analytics/useAdminMobilityAnalytics.ts",
    );
    expect(src).toContain("resolveFareAmount(ride.final_price, ride.actual_fare)");
    expect(src).toContain("sumFareAmounts(completedRides)");
    expect(src).not.toContain("ride.final_price ?? ride.actual_fare");
  });

  it("AdminMobilityService soma pelo SSOT", () => {
    const src = read("src/core/admin/services/AdminMobilityService.ts");
    expect(src).toContain("completed_value: sumFareAmounts(completedRides)");
    expect(src).not.toContain("ride.final_price ?? 0");
  });

  it("getRideStats busca actual_fare e normaliza na leitura", () => {
    const src = read("src/core/admin/services/MobilityAdminQueryService.ts");
    expect(src).toContain('"status, final_price, actual_fare"');
    expect(src).toContain("parseFareMoney(ride.final_price)");
    expect(src).toContain("parseFareMoney(ride.actual_fare)");
  });

  it("admin.queries nao usa getNumeric cru em fare", () => {
    const src = read("src/core/admin/services/admin.queries.ts");
    expect(src).toContain("resolveFareAmount(ride.final_price, ride.actual_fare)");
    expect(src).toContain("parseFareMoney(raw.final_price)");
    expect(src).not.toContain("getNumeric(ride.final_price");
    expect(src).not.toContain("getNumeric(raw.final_price");
  });
});
