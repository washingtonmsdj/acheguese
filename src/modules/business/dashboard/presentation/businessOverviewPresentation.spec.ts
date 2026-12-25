import { describe, expect, it } from "vitest";
import { resolveOverviewAddress } from "./businessOverviewPresentation";

describe("resolveOverviewAddress", () => {
  it("prefere o endereço direto sem espaços sobrando", () => {
    expect(
      resolveOverviewAddress({
        business_address: "  Rua A, 10 ",
        address: { street: "Rua B", number: "20" },
      }),
    ).toBe("Rua A, 10");
  });

  it("usa rua e número do endereço estruturado", () => {
    expect(
      resolveOverviewAddress({
        business_address: "   ",
        address: { street: "Rua B", number: "20" },
      }),
    ).toBe("Rua B, 20");
    expect(resolveOverviewAddress({ address: { street: "Rua B" } })).toBe("Rua B");
  });

  it("retorna null sem endereço aproveitável", () => {
    expect(resolveOverviewAddress({})).toBeNull();
    expect(resolveOverviewAddress({ business_address: " ", address: { street: null } })).toBeNull();
  });
});
