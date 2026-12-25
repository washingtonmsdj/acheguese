import { describe, expect, it } from "vitest";
import { PRODUCT_MODULE_REGISTRY } from "@/shared/config/productModuleRegistry";
import { centralRoutes } from "@/core/routing/config/centralRoutes";
import {
  isPublicRuntimeRoute,
  requiresPreContextAuthentication,
} from "@/core/routing/config/authRequiredRuntimeRoutes";
import { areaPath, getArea, isAreaSlug } from "../nordeste/areas";
import {
  businessContactHrefs,
  filterBusinesses,
} from "../nordeste/directoryUtils";
import { BUSINESSES, type TerritoryBusiness } from "../nordeste/territoryContent";

const biz = (over: Partial<TerritoryBusiness>): TerritoryBusiness => ({
  id: 1,
  name: "Farmácia do Bairro",
  category: "Farmácia",
  group: "saude",
  hood: "santa-cruz",
  address: "Rua A, 10",
  phone: "(71) 99999-0000",
  instagram: "@farmacia.bairro",
  website: "https://example.com",
  ...over,
});

const FIXTURE: TerritoryBusiness[] = [
  biz({}),
  biz({ id: 2, name: "Pizzaria Boa", category: "Pizzaria", group: "comer", hood: "nordeste-de-amaralina" }),
  biz({ id: 3, name: "Escola Saber", category: "Escola", group: "educacao", hood: "complexo" }),
  biz({ id: 4, name: "Mercado Central", category: "Mercado", group: "mercado", hood: "vale-das-pedrinhas", phone: "", instagram: "", website: "" }),
];

describe("comercio public flow (T4 #50)", () => {
  it("diretorio: busca sem acento, varios termos, bairro e grupo combinados", () => {
    expect(filterBusinesses(FIXTURE, "farmacia", "todos", "todos").map((b) => b.id)).toEqual([1]);
    expect(filterBusinesses(FIXTURE, "pizzaria amaralina", "todos", "todos")).toEqual([]);
    expect(filterBusinesses(FIXTURE, "", "santa-cruz", "todos").map((b) => b.id)).toEqual([1, 3]);
    expect(filterBusinesses(FIXTURE, "inexistente", "todos", "todos")).toEqual([]);
    expect(filterBusinesses(BUSINESSES, "", "todos", "todos")).toHaveLength(BUSINESSES.length);
  });

  it("fronteira: grupo comer/educacao no diretorio nao e gastronomia nem modulo educacao", () => {
    expect(filterBusinesses(FIXTURE, "", "todos", "comer").map((b) => b.id)).toEqual([2]);
    expect(filterBusinesses(FIXTURE, "", "todos", "educacao").map((b) => b.id)).toEqual([3]);
    // Lifecycle: comercio ativo; gastronomia ativa dependendo de business;
    // educacao pausada (superficie /educacao nao e servida pelo portal).
    expect(PRODUCT_MODULE_REGISTRY.business.status).toBe("active");
    expect(PRODUCT_MODULE_REGISTRY.gastronomy).toMatchObject({
      status: "active",
      dependsOnProductModules: ["business"],
    });
    expect(PRODUCT_MODULE_REGISTRY.education.status).toBe("paused");
  });

  it("empresa -> contato: so dado verificado vira link", () => {
    expect(businessContactHrefs(FIXTURE[0])).toEqual({
      phone: "tel:+5571999990000",
      instagram: "https://www.instagram.com/farmacia.bairro/",
      website: "https://example.com",
    });
    expect(businessContactHrefs(FIXTURE[3])).toEqual({});
  });

  it("rota publica /comercio com grupo compartilhavel; gestao so na Central autenticada", () => {
    expect(isAreaSlug("comercio")).toBe(true);
    expect(getArea("comercio").label).toBe("Comércio");
    expect(areaPath("comercio")).toBe("/comercio");
    expect(areaPath("comercio", { grupo: "mercado" })).toBe("/comercio?grupo=mercado");
    expect(isPublicRuntimeRoute("/comercio")).toBe(true);
    expect(requiresPreContextAuthentication("/comercio")).toBe(false);
    expect(centralRoutes.empresas.list).toBe("/central/empresas");
    expect(centralRoutes.empresas.manage("abc")).toBe("/central/empresas/abc");
    expect(requiresPreContextAuthentication("/central/empresas")).toBe(true);
    expect(isPublicRuntimeRoute("/central/empresas")).toBe(false);
  });
});
