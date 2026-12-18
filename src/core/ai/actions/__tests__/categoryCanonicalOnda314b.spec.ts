import { beforeEach, describe, expect, it, vi } from "vitest";
import { SearchBusinessesActionHandler } from "../SearchBusinessesActionHandler";
import { SearchServicesActionHandler } from "../SearchServicesActionHandler";
import type { AIIntent } from "../../domain/types";
import { BusinessService } from "@/core/business/services/BusinessService";
import { ProfessionalService } from "@/core/professional";
import { resolveProfessionalCategory } from "@/core/professional/categories";
import {
  normalizeBusinessCategoryId,
  resolveBusinessCategoryId,
} from "@/shared/taxonomy/businessCategories";

vi.mock("@/core/business/services/BusinessService", () => ({
  BusinessService: { getBusinessesList: vi.fn(), getBusinessesByIds: vi.fn() },
}));
vi.mock("@/core/business/services/BusinessUrlService", () => ({
  BusinessUrlService: { getCanonicalUrl: vi.fn(() => "/empresa") },
}));
vi.mock("@/core/business/BusinessHoursService", () => ({
  BusinessHoursService: { listTemporarilyClosedBusinessIds: vi.fn() },
}));
vi.mock("@/core/geospatial", () => ({
  spatialSearchService: { searchHybrid: vi.fn() },
}));
vi.mock("@/core/professional", () => ({
  ProfessionalService: { getProfessionals: vi.fn() },
}));
vi.mock("@/core/professional/services/ProfessionalUrlService", () => ({
  ProfessionalUrlService: {
    getCanonicalUrlFromGeographicPath: vi.fn(() => "/profissional"),
    resolveByProfessionalDataId: vi.fn(),
    resolveById: vi.fn(),
    getCanonicalUrl: vi.fn(() => "/profissional"),
  },
}));

const getBusinessesList = vi.mocked(BusinessService.getBusinessesList);
const getProfessionals = vi.mocked(ProfessionalService.getProfessionals);

function intent(type: AIIntent["type"], category?: string): AIIntent {
  return {
    type,
    query: category ?? "busca",
    normalizedQuery: category ?? "busca",
    confidence: 0.8,
    filters: { category, tags: [] },
    source: "ai",
  };
}

describe("onda314b — categoria livre da IA nao vira eq impossivel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getBusinessesList.mockResolvedValue({ businesses: [], nextPage: undefined });
    getProfessionals.mockResolvedValue([]);
  });

  it("resolveProfessionalCategory: canonico, acento/caixa, plural e alias", () => {
    expect(resolveProfessionalCategory("eletricista")).toBe("eletricista");
    expect(resolveProfessionalCategory("Eletricista")).toBe("eletricista");
    expect(resolveProfessionalCategory("eletricistas")).toBe("eletricista");
    expect(resolveProfessionalCategory("pintores")).toBe("pintor");
    expect(resolveProfessionalCategory("técnico celular")).toBe("tecnico_celular");
    expect(resolveProfessionalCategory("jurídico")).toBe("juridico");
    // Termo do fallback local que nao e id canonico.
    expect(resolveProfessionalCategory("advogado")).toBe("juridico");
  });

  it("resolveProfessionalCategory: ambiguo/desconhecido omite, nunca cru", () => {
    for (const term of ["arquiteto", "marceneiro", "tecnico", "conserto", "reparo", "xyz", "", "  ", undefined, null, 42]) {
      expect(resolveProfessionalCategory(term)).toBeUndefined();
    }
  });

  it("resolveBusinessCategoryId: canonico, alias, rotulo e subcategoria SSOT", () => {
    expect(resolveBusinessCategoryId("restaurante")).toBe("restaurante");
    expect(resolveBusinessCategoryId("Pizzaria")).toBe("restaurante");
    expect(resolveBusinessCategoryId("Gastronomia")).toBe("restaurante");
    expect(resolveBusinessCategoryId("Farmácias")).toBe("farmacia");
    expect(resolveBusinessCategoryId("pet shop")).toBe("servicos");
    expect(resolveBusinessCategoryId("academia")).toBe("lazer");
    expect(resolveBusinessCategoryId("desconhecida")).toBeUndefined();
    expect(resolveBusinessCategoryId(undefined)).toBeUndefined();
  });

  it("normalizeBusinessCategoryId mantem comportamento (default outros)", () => {
    expect(normalizeBusinessCategoryId("pizzaria")).toBe("restaurante");
    expect(normalizeBusinessCategoryId("desconhecida")).toBe("outros");
    expect(normalizeBusinessCategoryId(null)).toBe("outros");
    expect(normalizeBusinessCategoryId("pet shop")).toBe("outros");
  });

  it("handler servicos: 'advogado' consulta juridico, nao eq advogado", async () => {
    await new SearchServicesActionHandler().execute(
      intent("service_search", "advogado"),
      {},
    );
    expect(getProfessionals).toHaveBeenCalledWith(
      expect.objectContaining({ category: "juridico", search: "advogado" }),
    );
  });

  it("handler servicos: categoria ambigua omitida, texto preservado", async () => {
    await new SearchServicesActionHandler().execute(
      intent("service_search", "marceneiro"),
      {},
    );
    expect(getProfessionals).toHaveBeenCalledWith(
      expect.objectContaining({ category: undefined, search: "marceneiro" }),
    );
  });

  it("handler empresas: 'Pizzaria' consulta restaurante; desconhecida omitida", async () => {
    const handler = new SearchBusinessesActionHandler();
    await handler.execute(intent("business_search", "Pizzaria"), {});
    expect(getBusinessesList).toHaveBeenCalledWith(
      expect.objectContaining({ category: "restaurante" }),
    );

    await handler.execute(intent("business_search", "oficina-xyz"), {});
    expect(getBusinessesList).toHaveBeenLastCalledWith(
      expect.objectContaining({ category: undefined }),
    );
  });
});
