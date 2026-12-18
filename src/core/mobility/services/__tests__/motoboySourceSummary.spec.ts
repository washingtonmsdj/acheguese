import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  resolveSourceBusinessDataSummary,
  resolveSourceBusinessId,
  resolveSourceLocationSummary,
  resolveSourcePlanCode,
  resolveSourceProfileSummary,
} from "../motoboySourceSummary";

/**
 * Onda43: the three integral casts of MotoboySourceResolverService
 * (location summary + the two business_data readers) had no spec in
 * the repo. The pure barrier must prove identity (the requested row,
 * not another one) and every projected field fail-closed: dirty
 * becomes null (absence), never a coerced value, and fields outside
 * the projection are not born in the summary.
 */
describe("resumo da fonte motoboy fail-closed (onda43)", () => {
  const locationRow = {
    id: "loc-1",
    name: "Centro",
    full_name: "Centro, Salvador",
    metadata: { center_latitude: -12.97, center_longitude: -38.5 },
  };

  it("resolve a localização pedida exatamente no contrato projetado", () => {
    expect(resolveSourceLocationSummary(locationRow, "loc-1")).toEqual(
      locationRow,
    );
    const withExtra = resolveSourceLocationSummary(
      { ...locationRow, slug: "centro", boundary: { type: "Polygon" } },
      "loc-1",
    );
    expect(withExtra).toEqual(locationRow);
    expect(withExtra).not.toHaveProperty("slug");
    expect(withExtra).not.toHaveProperty("boundary");
  });

  it("sem id provado da localização pedida não há resumo", () => {
    expect(resolveSourceLocationSummary(locationRow, "loc-2")).toBeNull();
    expect(
      resolveSourceLocationSummary({ ...locationRow, id: 42 }, "42"),
    ).toBeNull();
    expect(
      resolveSourceLocationSummary({ ...locationRow, id: "" }, ""),
    ).toBeNull();
    expect(resolveSourceLocationSummary(null, "loc-1")).toBeNull();
    expect(resolveSourceLocationSummary("loc-1", "loc-1")).toBeNull();
    expect(resolveSourceLocationSummary([locationRow], "loc-1")).toBeNull();
  });

  it("campo sujo da localização vira ausência, nunca coagido", () => {
    expect(
      resolveSourceLocationSummary(
        { id: "loc-1", name: 42, full_name: { nome: "Centro" }, metadata: [] },
        "loc-1",
      ),
    ).toEqual({ id: "loc-1", name: null, full_name: null, metadata: null });
    expect(
      resolveSourceLocationSummary(
        { ...locationRow, metadata: "centro" },
        "loc-1",
      )?.metadata,
    ).toBeNull();
    expect(
      resolveSourceLocationSummary({ id: "loc-1" }, "loc-1"),
    ).toEqual({ id: "loc-1", name: null, full_name: null, metadata: null });
  });

  const businessRow = {
    id: "biz-1",
    profile_id: "prof-1",
    business_name: "Padaria Central",
    location_id: "loc-1",
    business_city: "Salvador",
  };

  it("resolve a empresa pedida por id exatamente no contrato projetado", () => {
    expect(
      resolveSourceBusinessDataSummary(businessRow, { id: "biz-1" }),
    ).toEqual(businessRow);
    const withExtra = resolveSourceBusinessDataSummary(
      { ...businessRow, cnpj: "00.000.000/0001-00", rating: 99 },
      { id: "biz-1" },
    );
    expect(withExtra).toEqual(businessRow);
    expect(withExtra).not.toHaveProperty("cnpj");
    expect(withExtra).not.toHaveProperty("rating");
  });

  it("resolve a empresa pedida por profile_id e recusa a de outro perfil", () => {
    expect(
      resolveSourceBusinessDataSummary(businessRow, { profileId: "prof-1" }),
    ).toEqual(businessRow);
    expect(
      resolveSourceBusinessDataSummary(businessRow, { profileId: "prof-2" }),
    ).toBeNull();
    expect(
      resolveSourceBusinessDataSummary(
        { ...businessRow, profile_id: 42 },
        { profileId: "42" },
      ),
    ).toBeNull();
    expect(
      resolveSourceBusinessDataSummary(
        { ...businessRow, profile_id: null },
        { profileId: "prof-1" },
      ),
    ).toBeNull();
  });

  it("sem id provado da empresa pedida não há resumo", () => {
    expect(
      resolveSourceBusinessDataSummary(businessRow, { id: "biz-2" }),
    ).toBeNull();
    expect(
      resolveSourceBusinessDataSummary(
        { ...businessRow, id: 42 },
        { profileId: "prof-1" },
      ),
    ).toBeNull();
    expect(
      resolveSourceBusinessDataSummary(
        { ...businessRow, id: "" },
        { id: "" },
      ),
    ).toBeNull();
    expect(
      resolveSourceBusinessDataSummary(null, { id: "biz-1" }),
    ).toBeNull();
    expect(
      resolveSourceBusinessDataSummary([businessRow], { id: "biz-1" }),
    ).toBeNull();
  });

  it("campo sujo da empresa vira ausência; location_id vazio não vence o ativo", () => {
    expect(
      resolveSourceBusinessDataSummary(
        {
          id: "biz-1",
          profile_id: 42,
          business_name: { nome: "Padaria" },
          location_id: "",
          business_city: 71,
        },
        { id: "biz-1" },
      ),
    ).toEqual({
      id: "biz-1",
      profile_id: null,
      business_name: null,
      location_id: null,
      business_city: null,
    });
    expect(
      resolveSourceBusinessDataSummary(
        { ...businessRow, location_id: 123 },
        { id: "biz-1" },
      )?.location_id,
    ).toBeNull();
  });

  it("fiação: os três leitores passam pela barreira, sem cast integral", () => {
    const service = readFileSync(
      "src/core/mobility/services/MotoboySourceResolverService.ts",
      "utf8",
    );
    // Leitura territorial delegada ao owner core/location (SSOT,
    // Mapa B onda21): sem acesso direto a `locations`, resumo ainda
    // sai pela barreira.
    expect(service).toContain(
      "const summary = resolveSourceLocationSummary(location, locationId);",
    );
    expect(service).toContain("createLocationRepository().findById(locationId)");
    expect(service).not.toContain('.from("locations")');
    expect(service).toContain(
      "return resolveSourceBusinessDataSummary(data, { id: businessId });",
    );
    expect(service).toContain(
      "return resolveSourceBusinessDataSummary(data, { profileId });",
    );
    expect(service).not.toContain("as SourceLocationSummary");
    expect(service).not.toContain("as SourceBusinessDataSummary");
    expect(service).toContain('from "./motoboySourceSummary"');
  });
});

/**
 * Onda44: adjacent unproven reads of the same service — the partial
 * cast in `getProfileSummaryById` and the raw `business_id`/
 * `plan_code` strings. Same fail-closed contract: proven identity
 * for the profile, non-empty-string proof for the scalars, dirty
 * becomes absence, never a coerced value.
 */
describe("adjacentes da fonte motoboy fail-closed (onda44)", () => {
  const profileRow = {
    id: "prof-1",
    name: "Padaria Central",
    city: "Salvador",
    neighborhood: "Centro",
    location_id: "loc-1",
  };

  it("resolve o perfil pedido exatamente no contrato projetado", () => {
    expect(resolveSourceProfileSummary(profileRow, "prof-1")).toEqual(
      profileRow,
    );
    const withExtra = resolveSourceProfileSummary(
      { ...profileRow, user_id: "user-1", phone: "71999999999" },
      "prof-1",
    );
    expect(withExtra).toEqual(profileRow);
    expect(withExtra).not.toHaveProperty("user_id");
    expect(withExtra).not.toHaveProperty("phone");
  });

  it("sem id provado do perfil pedido não há resumo", () => {
    expect(resolveSourceProfileSummary(profileRow, "prof-2")).toBeNull();
    expect(
      resolveSourceProfileSummary({ ...profileRow, id: 42 }, "42"),
    ).toBeNull();
    expect(
      resolveSourceProfileSummary({ ...profileRow, id: "" }, ""),
    ).toBeNull();
    expect(resolveSourceProfileSummary(null, "prof-1")).toBeNull();
    expect(resolveSourceProfileSummary([profileRow], "prof-1")).toBeNull();
  });

  it("locationId provado tem precedência; sujo/vazio não vence o location_id provado", () => {
    expect(
      resolveSourceProfileSummary(
        { ...profileRow, locationId: "loc-camel" },
        "prof-1",
      )?.location_id,
    ).toBe("loc-camel");
    expect(
      resolveSourceProfileSummary(
        { ...profileRow, locationId: 123 },
        "prof-1",
      )?.location_id,
    ).toBe("loc-1");
    expect(
      resolveSourceProfileSummary(
        { ...profileRow, locationId: "" },
        "prof-1",
      )?.location_id,
    ).toBe("loc-1");
    expect(
      resolveSourceProfileSummary(
        { id: "prof-1", locationId: "loc-camel" },
        "prof-1",
      ),
    ).toEqual({
      id: "prof-1",
      name: null,
      city: null,
      neighborhood: null,
      location_id: "loc-camel",
    });
  });

  it("campo sujo do perfil vira ausência; território sujo nas duas grafias é null", () => {
    expect(
      resolveSourceProfileSummary(
        {
          id: "prof-1",
          name: 42,
          city: { nome: "Salvador" },
          neighborhood: ["Centro"],
          locationId: 123,
          location_id: "",
        },
        "prof-1",
      ),
    ).toEqual({
      id: "prof-1",
      name: null,
      city: null,
      neighborhood: null,
      location_id: null,
    });
  });

  it("business_id/plan_code só resolvem como string não-vazia provada", () => {
    expect(resolveSourceBusinessId({ business_id: "biz-1" })).toBe("biz-1");
    expect(resolveSourcePlanCode({ plan_code: "pro" })).toBe("pro");
    expect(resolveSourceBusinessId({ business_id: 42 })).toBeNull();
    expect(resolveSourceBusinessId({ business_id: "" })).toBeNull();
    expect(resolveSourceBusinessId({ business_id: { id: "biz-1" } })).toBeNull();
    expect(resolveSourceBusinessId({})).toBeNull();
    expect(resolveSourceBusinessId(null)).toBeNull();
    expect(resolveSourceBusinessId([{ business_id: "biz-1" }])).toBeNull();
    expect(resolveSourcePlanCode({ plan_code: 42 })).toBeNull();
    expect(resolveSourcePlanCode({ plan_code: "" })).toBeNull();
    expect(resolveSourcePlanCode({ plan_code: ["pro"] })).toBeNull();
    expect(resolveSourcePlanCode(null)).toBeNull();
    expect(resolveSourcePlanCode("pro")).toBeNull();
  });

  it("fiação: adjacentes passam pela barreira, sem cast parcial nem string crua", () => {
    const service = readFileSync(
      "src/core/mobility/services/MotoboySourceResolverService.ts",
      "utf8",
    );
    expect(service).toContain(
      "return resolveSourceProfileSummary(profile, sourceId);",
    );
    expect(service).toContain(
      "resolveSourceBusinessId(gastronomyById)",
    );
    expect(service).toContain(
      "resolveSourceBusinessId(byGastronomyProfileId)",
    );
    expect(service).toContain("resolveSourcePlanCode(currentPlan)");
    expect(service).not.toContain("profileRecord");
    expect(service).not.toContain("gastronomyById?.business_id");
    expect(service).not.toContain("byGastronomyProfileId?.business_id");
    expect(service).not.toContain("byGastronomyProfileId.business_id");
    expect(service).not.toContain("currentPlan?.plan_code");
    expect(service).not.toContain("currentPlan.plan_code");
  });
});
