import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

// Pagamentos onda 13: exibições fora do admin liam final_price cru
// (negativo/NaN/>2 casas exibido e somado; final corrompido apagava
// actual_fare/suggested_price válidos). Tudo pelo SSOT fareMoney.
describe("fare display fail-closed (onda 13)", () => {
  it("RideHistoryUnified filtra, soma e exibe pelo SSOT", () => {
    const src = read("src/modules/mobility/components/RideHistoryUnified.tsx");
    expect(src).not.toContain("parseFareMoney(ride.final_price) ?? 0");
    expect(src).toContain("totalSpent: sumFareAmounts(completed)");
    expect(src).not.toContain("ride.final_price ?? 0");
    expect(src).not.toContain("formatBrl(ride.final_price)");
  });

  it("DriverRidesList resolve final -> actual -> suggested pelo SSOT", () => {
    const src = read("src/core/mobility/components/driver/DriverRidesList.tsx");
    expect(src).toMatch(/resolveFareAmountOrNull\s*\(/);
    expect(src).toContain("ride.final_price");
    expect(src).toContain("ride.actual_fare");
    expect(src).toContain("ride.suggested_price");
    expect(src).toContain("Sem valor");
    expect(src).not.toContain("ride.final_price ?? ride.suggested_price");
  });

  it("ActiveRideWidget só exibe fare válido", () => {
    const src = read("src/modules/mobility/components/ActiveRideWidget.tsx");
    expect(src).toContain("parseFareMoney(ride.final_price)");
    expect(src).not.toContain("formatBrl(ride.final_price)");
  });
});
