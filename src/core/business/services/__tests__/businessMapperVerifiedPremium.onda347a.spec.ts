import { describe, expect, it } from "vitest";
import { mapBusinessDataToBusiness } from "../business.mappers";
import { isBusinessSlugSafetyBypassAllowed } from "@/core/public-identity/domain/businessSlugSafety";
import type { BusinessDataWithProfiles } from "../../types";

function mapWith(flags: Record<string, unknown>) {
  return mapBusinessDataToBusiness({
    profile_id: "biz-1",
    business_name: "Padaria Central",
    category: "restaurante",
    status: "active",
    metadata: {},
    ...flags,
  } as unknown as BusinessDataWithProfiles);
}

describe("onda347a mapper: is_verified/is_premium só com true provado", () => {
  it.each(["false", "0", 1, {}, []])(
    "valor fora do contrato %j não vira verificado nem premium",
    (value) => {
      const business = mapWith({ is_verified: value, is_premium: value });
      expect(business.is_verified).toBe(false);
      expect(business.is_premium).toBe(false);
    },
  );

  it("true provado atravessa; false/nulo/ausente seguem false", () => {
    const proven = mapWith({ is_verified: true, is_premium: true });
    expect(proven.is_verified).toBe(true);
    expect(proven.is_premium).toBe(true);

    for (const value of [false, null, undefined]) {
      const business = mapWith({ is_verified: value, is_premium: value });
      expect(business.is_verified).toBe(false);
      expect(business.is_premium).toBe(false);
    }
  });

  it('is_verified "false" não concede bypass de segurança do slug', () => {
    const corrupt = mapWith({ is_verified: "false" });
    expect(
      isBusinessSlugSafetyBypassAllowed({
        isVerifiedOfficial: Boolean(corrupt.is_verified),
      }),
    ).toBe(false);

    const proven = mapWith({ is_verified: true });
    expect(
      isBusinessSlugSafetyBypassAllowed({
        isVerifiedOfficial: Boolean(proven.is_verified),
      }),
    ).toBe(true);
  });
});
