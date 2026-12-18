import { describe, expect, it } from "vitest";

import {
  mapBusinessDataToBusiness,
  normalizeBusinessStatus,
} from "../business.mappers";

function mappedStatus(status: unknown) {
  return mapBusinessDataToBusiness({
    profile_id: "profile-1",
    location_id: null,
    business_name: "Loja",
    status: status as string,
  }).status;
}

describe("status da empresa na Central — sem 'active' inventado (onda 330A)", () => {
  it("status ausente, nulo, em branco ou desconhecido vira 'unknown' declarado", () => {
    expect(mappedStatus(undefined)).toBe("unknown");
    expect(mappedStatus(null)).toBe("unknown");
    expect(mappedStatus("")).toBe("unknown");
    expect(mappedStatus("   ")).toBe("unknown");
    expect(mappedStatus("archived")).toBe("unknown");
    expect(normalizeBusinessStatus(42)).toBe("unknown");
  });

  it("status conhecido passa intacto, inclusive 'deleted'", () => {
    for (const status of ["active", "inactive", "pending", "suspended", "deleted"]) {
      expect(mappedStatus(status)).toBe(status);
    }
    expect(mappedStatus(" Active ")).toBe("active");
  });

  it("'unknown' não libera os gates de empresa ativa nem vaza enum cru", () => {
    const status = mappedStatus(null);
    // Gates da Central (Configurações/identidade) exigem "active" provado.
    expect(status === "active").toBe(false);
  });

});
