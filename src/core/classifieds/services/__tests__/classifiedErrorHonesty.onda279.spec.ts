import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 279 — erro nao e vazio nos classificados (cliente honesto).
// searchClassifieds/getClassifiedsBySeller/getSellersWithAds engoliam
// o erro do banco e devolviam []: busca "sem resultados", vendedor
// "sem anuncios"/"nao encontrado" e regiao "sem vendedores" eram
// indistinguiveis de falha. Queries irmas ja lancavam; agora estas
// tambem, e hooks/paginas expoem erro com retry.

const db = vi.hoisted(() => {
  const state: { result: { data: unknown; error: unknown } } = {
    result: { data: [], error: null },
  };
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "neq", "in", "or", "order", "limit", "range"]) {
    builder[method] = () => builder;
  }
  builder.then = (
    resolve: (value: { data: unknown; error: unknown }) => void,
  ) => resolve(state.result);
  return { state, from: vi.fn(() => builder) };
});

vi.mock("@/integrations/supabase", () => ({ supabase: { from: db.from } }));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));
vi.mock("@/core/location", () => ({
  applyTerritoryFilter: (query: unknown) => query,
  LocationHierarchyReadService: { getDescendantIds: vi.fn(async () => []) },
}));
vi.mock("@/core/location/services/LocationService", () => ({
  LocationService: class {
    async getLocationById() {
      return { location: { type: "city", parent_id: null } };
    }
  },
}));
vi.mock("@/core/location/repositories/createLocationRepository", () => ({
  createLocationRepository: () => ({}),
}));

import {
  getClassifiedsBySeller,
  getSellersWithAds,
  searchClassifieds,
} from "../classifieds.queries";

const read = (path: string) => readFileSync(path, "utf8");

beforeEach(() => {
  db.state.result = { data: [], error: null };
});

describe("classifieds erro honesto (onda 279)", () => {
  it("erro do banco rejeita nas tres queries (nao vira [])", async () => {
    db.state.result = {
      data: null,
      error: { message: "boom", code: "XX000" },
    };
    await expect(searchClassifieds("sofa")).rejects.toMatchObject({
      message: "boom",
    });
    await expect(getClassifiedsBySeller("seller-1")).rejects.toMatchObject({
      message: "boom",
    });
    await expect(getSellersWithAds()).rejects.toMatchObject({
      message: "boom",
    });
  });

  it("vazio real continua [] (sem erro, sem anuncio)", async () => {
    await expect(searchClassifieds("sofa")).resolves.toEqual([]);
    await expect(getClassifiedsBySeller("seller-1")).resolves.toEqual([]);
    await expect(getSellersWithAds()).resolves.toEqual([]);
  });

  it("hooks nao engolem erro em []/null e expoem refetch", () => {
    const vendedores = read("src/modules/classifieds/hooks/useVendedores.ts");
    expect(vendedores).not.toContain("catch {");
    expect(vendedores).toContain("refetch: query.refetch");

    const perfil = read("src/modules/classifieds/hooks/useVendedorPerfil.ts");
    expect(perfil).not.toContain("catch {");
    // null reservado: sem sellerId e perfil inexistente
    expect(perfil).toContain("if (!profile) return null;");
    expect(perfil).toContain("refetch: query.refetch");
  });

  it("paginas distinguem erro de vazio/nao-encontrado, com retry", () => {
    const perfilPage = read(
      "src/modules/classifieds/pages/VendedorPerfilPage.tsx",
    );
    expect(perfilPage).toContain("if (error && !vendedor)");
    expect(perfilPage).toContain("Não foi possível carregar o vendedor");
    expect(perfilPage).toContain("Tentar novamente");
    // nao-encontrado continua existindo para perfil inexistente
    expect(perfilPage).toContain("Vendedor não encontrado");

    const listPage = read("src/modules/classifieds/pages/ClassificadosPage.tsx");
    expect(listPage).toContain("vendedoresError");
    // Banner de erro vive na secao de listagem (301B), nao duplicado na pagina.
    const listSection = read(
      "src/modules/classifieds/sections/ClassifiedsListagemSection.tsx",
    );
    expect(listSection).toContain("Não foi possível carregar os vendedores");
  });
});
