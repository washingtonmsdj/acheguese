import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Trava de regressão (onda 10): update/delete Supabase sem `.select()`
 * devolve error=null mesmo quando o RLS filtra a linha — sucesso falso.
 * Toda mutação de linha única precisa confirmar a linha afetada.
 * Exceções são só bulk/idempotente/genérico, listadas com motivo.
 * Mutação nova sem select quebra este teste: confirme a linha ou
 * justifique a exceção aqui.
 */
const ALLOWLIST: Record<string, string> = {
  // bulk: desmarcar destaque das outras fotos; 0 linhas é legítimo
  "src/core/business/services/BusinessGalleryService.ts:update": "bulk",
  // confirma via query.select("id").single() logo após montar a query
  "src/core/business/services/businessCatalogService.ts:update": "query-select",
  "src/core/business/services/businessCatalogService.ts:delete": "query-select",
  // unlike idempotente: 0 linhas = já não curtia
  "src/core/comments/services/comments.mutations.ts:delete": "idempotente",
  // limpar todos os salvos; 0 linhas = já estava vazio
  "src/core/engagement/services/ProfileSavedEntityService.ts:delete": "bulk",
  // marcar todos os alertas como lidos; 0 linhas = nenhum não lido
  "src/core/family/services/FamilyService.ts:update": "bulk",
  // eq(read,false): 0 linhas = já lida
  "src/core/notifications/services/NotificationService.ts:update": "idempotente",
  // desmarcar todas as primárias antes de marcar a nova
  "src/core/residence/services/ResidenceService.ts:update": "bulk",
  // remover/substituir conjunto de membros do grupo
  "src/core/territorial/repositories/TerritorialGroupRepositorySupabase.ts:delete": "bulk",
  // helper genérico updateWhere: filtro arbitrário do chamador (bulk)
  "src/integrations/supabase/services/supabaseHelpers.ts:update": "generico",
};

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name !== "__tests__" && name !== "node_modules") walk(p, out);
    } else if (/\.tsx?$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name)) {
      out.push(p);
    }
  }
  return out;
}

describe("mutações confirmam linha afetada", () => {
  it("nenhum update/delete Supabase sem select fora da allowlist", () => {
    const root = process.cwd();
    const offenders: string[] = [];
    for (const file of walk(join(root, "src"))) {
      const text = readFileSync(file, "utf8");
      const rel = relative(root, file).replaceAll("\\", "/");
      for (const m of text.matchAll(/\.(update|delete)\s*\(/g)) {
        const start = text.lastIndexOf(";", m.index);
        const end = text.indexOf(";", m.index);
        const stmt = text.slice(start, end === -1 ? undefined : end);
        if (!stmt.includes(".from(")) continue;
        if (stmt.slice(m.index - start).includes(".select(")) continue;
        if (ALLOWLIST[`${rel}:${m[1]}`]) continue;
        const line = text.slice(0, m.index).split("\n").length;
        offenders.push(`${rel}:${line} .${m[1]}() sem .select()`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
