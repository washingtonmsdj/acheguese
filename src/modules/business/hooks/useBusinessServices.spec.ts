import { describe, expect, it } from "vitest";
import { toPublicService } from "./useBusinessServices";
import type { BusinessCatalogItem } from "@/core/business/services/businessCatalogService";

describe("toPublicService", () => {
  it("projecao publica nao descarta o servico (bug do mapper anterior)", () => {
    const item = {
      id: "s1",
      kind: "service",
      name: "Corte",
      description: null,
      price: 0,
      duration: 60,
      active: false,
      category: null,
      image: null,
    } as unknown as BusinessCatalogItem;
    expect(toPublicService(item, "profile-1")).toMatchObject({
      id: "s1",
      business_id: "profile-1",
      active: false,
      duration: "60",
      price: 0,
    });
  });
});
