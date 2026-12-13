import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// Onda 25: próxima classe do relatório geral de segurança após o
// encerramento da classe de prazos (ondas 17–24) — funções
// SECURITY DEFINER sem search_path fixo (regra do SECURITY.md:
// nenhuma RPC SECURITY DEFINER exposta sem search_path fixo;
// classe "Function Search Path Mutable" do Security Advisor).
//
// Sem search_path fixo, a resolução de nomes sem qualificação numa
// função DEFINER usa o search_path da sessão chamadora: objeto criado
// por papel menos privilegiado em esquema à frente de public pode
// sombrear tabelas/funções reais e rodar com o privilégio do dono.
//
// A varredura reconstrói a definição VIGENTE de cada função da
// linhagem (CREATE/ALTER/DROP em ordem, identidade = esquema + nome +
// tipos dos argumentos) e exige: toda função cuja definição vigente é
// SECURITY DEFINER tem search_path fixo (no CREATE ou via ALTER).

const MIGRATIONS_ROOT = "supabase/migrations";
const FIX_MIGRATION =
  "20261212520000_pin_search_path_security_definer_functions.sql";

const migrationFiles = readdirSync(MIGRATIONS_ROOT)
  .filter((name) => name.endsWith(".sql"))
  .sort();
const readMigration = (name: string) =>
  readFileSync(join(MIGRATIONS_ROOT, name), "utf8");

function splitTopLevel(raw: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  let inString = false;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === "'") inString = !inString;
    if (!inString) {
      if (ch === "(") depth += 1;
      if (ch === ")") depth -= 1;
      if (ch === "," && depth === 0) {
        parts.push(current);
        current = "";
        continue;
      }
    }
    current += ch;
  }
  if (current.trim()) parts.push(current);
  return parts;
}

function argTypes(rawArgs: string): string {
  const normalized = rawArgs.replace(/\s+/g, " ").trim().toLowerCase();
  if (!normalized) return "";
  const types: string[] = [];
  for (const part of splitTopLevel(normalized)) {
    const withoutDefault = part.split(/\bdefault\b/)[0].trim();
    let tokens = withoutDefault.split(" ").filter(Boolean);
    while (tokens[0] === "in" || tokens[0] === "inout" || tokens[0] === "variadic") {
      tokens = tokens.slice(1);
    }
    if (tokens[0] === "out") continue;
    if (tokens.length >= 2) tokens = tokens.slice(1);
    types.push(
      tokens
        .join(" ")
        .replace(/\b(?:public|private|auth|extensions|pg_catalog)\./g, ""),
    );
  }
  return types.join(", ");
}

function balancedArgs(sql: string, openParenIndex: number): { args: string; end: number } {
  let depth = 0;
  let inString = false;
  for (let i = openParenIndex; i < sql.length; i += 1) {
    const ch = sql[i];
    if (ch === "'") inString = !inString;
    if (inString) continue;
    if (ch === "(") depth += 1;
    if (ch === ")") {
      depth -= 1;
      if (depth === 0) {
        return { args: sql.slice(openParenIndex + 1, i), end: i + 1 };
      }
    }
  }
  return { args: sql.slice(openParenIndex + 1), end: sql.length };
}

interface FunctionState {
  definer: boolean;
  searchPath: boolean;
  file: string;
}

function sweepLineage(): Map<string, FunctionState> {
  const functions = new Map<string, FunctionState>();
  const createRe =
    /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:IF\s+NOT\s+EXISTS\s+)?("?[\w]+"?\.)?"?([\w]+)"?\s*\(/gi;
  const alterRe =
    /ALTER\s+FUNCTION\s+(?:IF\s+EXISTS\s+)?("?[\w]+"?\.)?"?([\w]+)"?\s*\(/gi;
  const dropRe =
    /DROP\s+FUNCTION\s+(?:IF\s+EXISTS\s+)?("?[\w]+"?\.)?"?([\w]+)"?/gi;

  for (const file of migrationFiles) {
    const sql = readMigration(file);
    const events: Array<{ index: number; kind: "create" | "alter" | "drop"; match: RegExpExecArray }> = [];
    for (const [kind, re] of [
      ["create", createRe],
      ["alter", alterRe],
      ["drop", dropRe],
    ] as const) {
      re.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = re.exec(sql)) !== null) {
        events.push({ index: match.index, kind, match });
      }
    }
    events.sort((a, b) => a.index - b.index);

    for (const event of events) {
      const schema = (event.match[1] ?? "public.")
        .replace(/\.$/, "")
        .replace(/"/g, "")
        .toLowerCase();
      const name = event.match[2].toLowerCase();
      const prefix = `${schema}.${name}(`;

      if (event.kind === "drop") {
        for (const key of [...functions.keys()]) {
          if (key.startsWith(prefix)) functions.delete(key);
        }
        continue;
      }

      const openParen = event.index + event.match[0].length - 1;
      const { args, end } = balancedArgs(sql, openParen);
      const key = `${prefix}${argTypes(args)})`;

      if (event.kind === "alter") {
        const tail = sql.slice(end, end + 120);
        if (/SET\s+search_path/i.test(tail)) {
          const state = functions.get(key);
          if (state) {
            state.searchPath = true;
            state.file = file;
          } else {
            for (const [otherKey, other] of functions) {
              if (otherKey.startsWith(prefix)) {
                other.searchPath = true;
                other.file = file;
              }
            }
          }
        }
        continue;
      }

      // CREATE: o trecho de configuração exclui o corpo dollar-quoted.
      const afterArgs = sql.slice(end, end + 200_000);
      const bodyMatch = /\bAS\s+\$(\w*)\$/i.exec(afterArgs);
      let config: string;
      if (bodyMatch) {
        const tag = bodyMatch[1];
        const bodyStart = end + bodyMatch.index;
        const close = sql.indexOf(`$${tag}$`, bodyStart + bodyMatch[0].length);
        const semi = close === -1 ? -1 : sql.indexOf(";", close);
        const segmentEnd = semi === -1 ? sql.length : semi;
        config =
          sql.slice(event.index, bodyStart) +
          (close === -1 ? "" : sql.slice(close + tag.length + 2, segmentEnd));
      } else {
        const semi = sql.indexOf(";", end);
        config = sql
          .slice(event.index, semi === -1 ? sql.length : semi)
          .replace(/'[^']*'/g, "''");
      }
      functions.set(key, {
        definer: /SECURITY\s+DEFINER/i.test(config),
        searchPath: /SET\s+search_path|search_path\s*=/i.test(config),
        file,
      });
    }
  }
  return functions;
}

const lineage = sweepLineage();
const offenders = [...lineage.entries()]
  .filter(([, state]) => state.definer && !state.searchPath)
  .map(([key]) => key)
  .sort();

const EXPECTED_PINNED = [
  "public.audit_education_lead_status_change()",
  "public.can_use_premium_link(uuid)",
  "public.cleanup_expired_cache()",
  "public.cleanup_old_logs()",
  "public.delete_cache(text)",
  "public.delete_cache_pattern(text)",
  "public.get_all_site_settings()",
  "public.get_cache(text)",
  "public.get_cache_stats()",
  "public.get_conversion_funnel(timestamptz, timestamptz)",
  "public.get_daily_events(text, timestamptz, timestamptz)",
  "public.get_event_statistics(text, timestamptz, timestamptz)",
  "public.get_logs_statistics(timestamptz, timestamptz)",
  "public.get_qr_code_analytics(uuid)",
  "public.get_user_journey(uuid, integer)",
  "public.log_role_change()",
  "public.log_slug_change()",
  "public.notify_upcoming_dpo_deadlines()",
  "public.search_logs(log_level, uuid, text, timestamptz, timestamptz, integer, integer)",
  "public.set_cache(text, jsonb, integer, text)",
  "public.update_business_favorites_count()",
  "public.update_business_recommendations_count()",
  "public.upsert_site_setting(text, jsonb, text)",
].sort();

describe("banco: SECURITY DEFINER sem search_path fixo (onda 25)", () => {
  it("a varredura enxerga a linhagem (não é verde vazio)", () => {
    const definers = [...lineage.values()].filter((s) => s.definer);
    expect(definers.length).toBeGreaterThan(400);
    // has_role é o exemplo conhecido de DEFINER com search_path fixo.
    const hasRole = [...lineage.entries()].find(([key]) =>
      key.startsWith("public.has_role("),
    );
    expect(hasRole?.[1].definer).toBe(true);
    expect(hasRole?.[1].searchPath).toBe(true);
  });

  it("nenhuma função SECURITY DEFINER vigente fica sem search_path fixo", () => {
    expect(offenders).toEqual([]);
  });

  it("a migration da onda fixa exatamente as 23 funções auditadas", () => {
    const sql = readMigration(FIX_MIGRATION);
    const alters = [...sql.matchAll(/ALTER\s+FUNCTION\s+(public\.[\w]+)\s*\(([^)]*)\)\s*SET\s+search_path\s*=\s*public,\s*pg_temp\s*;/gi)].map(
      (m) => `${m[1].toLowerCase()}(${argTypes(m[2])})`,
    );
    expect(alters.sort()).toEqual(EXPECTED_PINNED);
  });

  it("a correção é só ALTER ... SET: nenhum corpo é redefinido", () => {
    const sql = readMigration(FIX_MIGRATION);
    expect(/CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION/i.test(sql)).toBe(false);
    expect(/DROP\s+FUNCTION/i.test(sql)).toBe(false);
  });

  it("as 23 funções seguem existindo como DEFINER — agora com caminho fixo", () => {
    for (const key of EXPECTED_PINNED) {
      const state = lineage.get(key);
      expect(state, key).toBeDefined();
      expect(state?.definer, key).toBe(true);
      expect(state?.searchPath, key).toBe(true);
      expect(state?.file, key).toBe(FIX_MIGRATION);
    }
  });
});
