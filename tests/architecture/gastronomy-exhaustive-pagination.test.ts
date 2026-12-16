import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (relative: string) => fs.readFileSync(path.join(ROOT, relative), "utf8");

// menu.queries.ts fica fora deste recorte: a leitura dele na pilha
// completa pressupoe as fases G1b/G2 (juncao/applicable_scope) e entra
// na fatia das fases, depois do apply pelo inspetor #660.
const MENU_SERVICE = "src/core/business/services/MenuService.ts";
const GASTRONOMY_QUERIES = "src/core/business/services/gastronomy.queries.ts";
const PROFILE_QUERIES = "src/core/profiles/services/profile.queries.ts";
const FAVORITES_QUERIES = "src/core/business/services/gastronomy.favorites.queries.ts";
const PIZZA_ADMIN = "src/core/business/niches/pizzaria/PizzaAdminService.ts";
const HELPER = "src/shared/utils/exhaustiveRead.ts";

// Leituras que prometem o conjunto inteiro nao podem ser uma consulta
// unica sem .range(): o PostgREST corta no teto de linhas em silencio.
describe("gastronomy exhaustive pagination", () => {
  it("helper pagina ate esgotar e nao devolve parcial em erro", () => {
    const helper = read(HELPER);
    expect(helper).toContain("EXHAUSTIVE_READ_PAGE_SIZE = 1000");
    expect(helper).toContain("if (error) return { data: null, error }");
    expect(helper).toContain("fetchAllRowsInChunks");
  });

  it.each([MENU_SERVICE, GASTRONOMY_QUERIES, PROFILE_QUERIES, FAVORITES_QUERIES, PIZZA_ADMIN])(
    "%s usa o helper compartilhado",
    (file) => {
      expect(read(file)).toContain("@/shared/utils/exhaustiveRead");
    },
  );

  it("MenuService sem options e exaustivo; com options pagina declarada", () => {
    const source = read(MENU_SERVICE);
    expect(source).toContain("fetchAllRowsInChunks<Record<string, unknown>, string>");
    expect(source).toContain(".order('id', { ascending: true })");
  });

  it("gastronomy.queries nao busca perfis/empresas em consulta unica", () => {
    const source = read(GASTRONOMY_QUERIES);
    expect(source).toContain("fetchActiveGastronomyProfilesByBusinessIds");
    expect(source).not.toContain(".in('business_id', businessIds)\n      .eq('status', 'active')");
    // Freeze do #660: nenhuma coluna de fase futura neste recorte.
    expect(source).not.toContain("public_metadata");
  });
});
