import { describe, expect, it } from "vitest";
import type { Business as CoreBusiness } from "@/core/business/types/Business";
import {
  isOwnedByActiveProfile,
  normalizeRealBusinessEntry,
} from "./presentation";

function coreBusiness(profileId: string): CoreBusiness {
  return {
    id: profileId,
    business_data_id: "business-data-1",
    profile_id: profileId,
    name: "Empresa",
    category: "outros",
    rating: 0,
    total_reviews: 0,
    recommendations_count: 0,
    favorites_count: 0,
    is_premium: false,
    is_verified: false,
  } as CoreBusiness;
}

describe("listagem de empresas: profile_id do dono (onda 289A)", () => {
  it("normalizeRealBusinessEntry preserva o profile_id do dono", () => {
    const entry = normalizeRealBusinessEntry(coreBusiness("dono-1"));
    expect(entry.profile_id).toBe("dono-1");
    expect(entry.business_data_id).toBe("business-data-1");
  });

  it("dono identificado é reconhecido para exclusão da métrica de favorito", () => {
    const entry = normalizeRealBusinessEntry(coreBusiness("dono-1"));
    expect(isOwnedByActiveProfile(entry, "dono-1")).toBe(true);
    expect(isOwnedByActiveProfile(entry, "outro-perfil")).toBe(false);
  });

  it("anônimo ou profile_id ausente nunca vira dono", () => {
    const entry = normalizeRealBusinessEntry(coreBusiness("dono-1"));
    expect(isOwnedByActiveProfile(entry, null)).toBe(false);
    expect(isOwnedByActiveProfile(entry, undefined)).toBe(false);
    expect(isOwnedByActiveProfile({}, "dono-1")).toBe(false);
    expect(isOwnedByActiveProfile({ profile_id: "" }, "")).toBe(false);
  });
});
