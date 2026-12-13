import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// Onda 26: resíduo de grants de EXECUTE abertos por padrão.
// Funções criadas antes de 20260825230922 nasceram com EXECUTE para
// PUBLIC, anon e authenticated (default histórico do projeto); os
// defaults viraram fail-closed em 20260825230922/20260926025000 e as
// ondas de julho/2026 revogaram subconjuntos revisados. Esta trava
// reconstrói os grants VIGENTES da linhagem inteira — CREATE/DROP,
// GRANT/REVOKE estáticos, GRANT/REVOKE sobre ALL FUNCTIONS e os blocos
// dinâmicos (DO $$ ... EXECUTE format('... ON FUNCTION %I.%I(%s) ...'),
// resolvidos pelos arrays de nomes de cada migration) — e trava o
// fechamento do resíduo sem desenho provado:
//   - internos sem chamador de navegador (rollup de analytics, job de
//     prazos do DPO, helper das rotinas de expiração service_role);
//   - funções de trigger órfãs (nenhum CREATE TRIGGER as liga; EXECUTE
//     direto em função de trigger é inútil por desenho);
//   - helpers puros de slug: sai o resíduo PUBLIC/anon e fica o papel
//     declarado na criação (authenticated).
// E trava que as RPCs com desenho de navegador NÃO foram tocadas.

const MIGRATIONS_ROOT = "supabase/migrations";
const FIX_MIGRATION =
  "20261212530000_revoke_residual_browser_execute_grants.sql";
const TRIGGER_REVOKE_FILE =
  "20260830053258_revoke_direct_execute_from_active_trigger_functions.sql";
const ERA1_END = "20260825230922_fail_closed_future_public_function_grants.sql";
const ERA3_START = "20260926025000_repair_postgres_function_default_privileges.sql";

const allFiles = readdirSync(MIGRATIONS_ROOT)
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

function initialGrants(file: string): Set<string> {
  if (file < ERA1_END) return new Set(["public", "anon", "authenticated", "service_role"]);
  if (file < ERA3_START) return new Set(["public", "service_role"]);
  return new Set(["service_role"]);
}

function parseRoles(raw: string): string[] {
  return raw
    .split(/\bWITH\b|\bCASCADE\b|\bRESTRICT\b/i)[0]
    .split(",")
    .map((r) => r.trim().replace(/"/g, "").toLowerCase())
    .filter(Boolean);
}

function hasExecute(privs: string): boolean {
  const p = privs.replace(/\s+/g, " ").trim().toLowerCase();
  return p.includes("execute") || /\ball\b/.test(p);
}

type Grants = Map<string, Set<string>>;

function sweepLineage(files: string[]): Grants {
  const funcs: Grants = new Map();
  const triggers = new Map<string, string>();
  const createRe =
    /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:IF\s+NOT\s+EXISTS\s+)?("?[\w]+"?\.)?"?([\w]+)"?\s*\(/gi;
  const dropRe =
    /DROP\s+FUNCTION\s+(?:IF\s+EXISTS\s+)?("?[\w]+"?\.)?"?([\w]+)"?(\s*\([^;]*?\))?/gi;
  const grantRe =
    /(GRANT|REVOKE)\s+([A-Za-z_,\s]+?)\s+ON\s+FUNCTION\s+("?[\w]+"?\.)?"?([\w]+)"?(\s*\((?:[^()]|\([^()]*\))*\))?\s+(TO|FROM)\s+([^;]+);/gi;
  const allRe =
    /(GRANT|REVOKE)\s+([A-Za-z_,\s]+?)\s+ON\s+ALL\s+FUNCTIONS\s+IN\s+SCHEMA\s+"?([\w]+)"?\s+(TO|FROM)\s+([^;]+);/gi;
  const trigRe =
    /CREATE\s+(?:OR\s+REPLACE\s+)?TRIGGER\s+"?([\w]+)"?[^;]*?EXECUTE\s+(?:FUNCTION|PROCEDURE)\s+("?[\w]+"?\.)?"?([\w]+)"?\s*\(/gi;
  const dropTrigRe = /DROP\s+TRIGGER\s+(?:IF\s+EXISTS\s+)?"?([\w]+)"?/gi;
  const arrayRe = /(\w+)\s+(?:CONSTANT\s+)?text\[\]\s*:=\s*ARRAY\[([\s\S]*?)\];/gi;
  const foreachRe = /FOREACH\s+\w+\s+IN\s+ARRAY\s+(\w+)/gi;
  const forAnyRe = /FOR\s+\w+\s+IN\s+SELECT[\s\S]*?proname\s*=\s*ANY\s*\(\s*(\w+)\s*\)/gi;
  const forOneRe = /FOR\s+\w+\s+IN\s+SELECT[\s\S]*?proname\s*=\s*'([\w]+)'/gi;
  const tmplRe =
    /'(REVOKE|GRANT)\s+([A-Za-z_ ]*?)\s+ON\s+FUNCTION\s+%I\.%I\((%s|)\)\s+(FROM|TO)\s+([^']+)'/gi;

  for (const file of files) {
    const sql = readMigration(file);
    type Event = { index: number; run: () => void };
    const events: Event[] = [];
    const collect = (re: RegExp, fn: (m: RegExpExecArray) => void) => {
      re.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = re.exec(sql)) !== null) {
        const match = m;
        events.push({ index: match.index, run: () => fn(match) });
      }
    };

    collect(createRe, (m) => {
      const schema = (m[1] ?? "public.").replace(/\.$/, "").replace(/"/g, "").toLowerCase();
      const name = m[2].toLowerCase();
      const openParen = m.index + m[0].length - 1;
      const { args } = balancedArgs(sql, openParen);
      const key = `${schema}.${name}(${argTypes(args)})`;
      if (!funcs.has(key)) funcs.set(key, initialGrants(file));
    });
    collect(dropRe, (m) => {
      const schema = (m[1] ?? "public.").replace(/\.$/, "").replace(/"/g, "").toLowerCase();
      const prefix = `${schema}.${m[2].toLowerCase()}(`;
      for (const key of [...funcs.keys()]) {
        if (key.startsWith(prefix)) funcs.delete(key);
      }
    });
    collect(trigRe, (m) => {
      const schema = (m[2] ?? "public.").replace(/\.$/, "").replace(/"/g, "").toLowerCase();
      if (schema === "public") triggers.set(m[1].toLowerCase(), m[3].toLowerCase());
    });
    collect(dropTrigRe, (m) => triggers.delete(m[1].toLowerCase()));
    collect(grantRe, (m) => {
      if (!hasExecute(m[2])) return;
      const schema = (m[3] ?? "public.").replace(/\.$/, "").replace(/"/g, "").toLowerCase();
      const name = m[4].toLowerCase();
      const roles = parseRoles(m[7]);
      let targets: string[] = [];
      if (m[5]) {
        const key = `${schema}.${name}(${argTypes(m[5].trim().slice(1, -1))})`;
        if (funcs.has(key)) targets = [key];
      }
      if (targets.length === 0) {
        targets = [...funcs.keys()].filter((k) => k.startsWith(`${schema}.${name}(`));
      }
      for (const key of targets) {
        const set = funcs.get(key)!;
        for (const role of roles) {
          if (m[1].toUpperCase() === "GRANT") set.add(role);
          else set.delete(role);
        }
      }
    });
    collect(allRe, (m) => {
      if (!hasExecute(m[2])) return;
      const schema = m[3].toLowerCase();
      const roles = parseRoles(m[5]);
      for (const [key, set] of funcs) {
        if (!key.startsWith(`${schema}.`)) continue;
        for (const role of roles) {
          if (m[1].toUpperCase() === "GRANT") set.add(role);
          else set.delete(role);
        }
      }
    });

    // Blocos dinâmicos: arrays de nomes + templates format().
    const arrays = new Map<string, string[]>();
    arrayRe.lastIndex = 0;
    let am: RegExpExecArray | null;
    while ((am = arrayRe.exec(sql)) !== null) {
      arrays.set(
        am[1].toLowerCase(),
        [...am[2].matchAll(/'([\w]+)'/g)].map((x) => x[1].toLowerCase()),
      );
    }
    const headers: Array<{ index: number; names: string[] | "TRIGGERS" }> = [];
    const collectHeader = (re: RegExp, resolve: (m: RegExpExecArray) => string[] | undefined) => {
      re.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = re.exec(sql)) !== null) {
        const names = resolve(m);
        if (names) headers.push({ index: m.index, names });
      }
    };
    collectHeader(foreachRe, (m) => arrays.get(m[1].toLowerCase()));
    collectHeader(forAnyRe, (m) => arrays.get(m[1].toLowerCase()));
    collectHeader(forOneRe, (m) => [m[1].toLowerCase()]);
    if (file === TRIGGER_REVOKE_FILE) headers.push({ index: 0, names: "TRIGGERS" });
    headers.sort((a, b) => a.index - b.index);

    tmplRe.lastIndex = 0;
    let tm: RegExpExecArray | null;
    while ((tm = tmplRe.exec(sql)) !== null) {
      const match = tm;
      let nameset: string[] | "TRIGGERS" | undefined;
      for (const h of headers) {
        if (h.index <= match.index) nameset = h.names;
        else break;
      }
      if (!nameset || !hasExecute(match[2])) continue;
      const roles = parseRoles(match[5]);
      const isGrant = match[1].toUpperCase() === "GRANT";
      events.push({
        index: match.index,
        run: () => {
          let targets: string[];
          if (nameset === "TRIGGERS") {
            const tset = new Set(triggers.values());
            targets = [...funcs.keys()].filter((k) => {
              const mm = /^public\.([\w]+)\(\)$/.exec(k);
              return mm !== null && tset.has(mm[1]);
            });
          } else {
            const set = nameset as string[];
            targets = [...funcs.keys()].filter((k) =>
              set.some((n) => k.startsWith(`public.${n}(`)),
            );
          }
          for (const key of targets) {
            const grants = funcs.get(key)!;
            for (const role of roles) {
              if (isGrant) grants.add(role);
              else grants.delete(role);
            }
          }
        },
      });
    }

    events.sort((a, b) => a.index - b.index);
    for (const event of events) event.run();
  }
  return funcs;
}

const withFix = sweepLineage(allFiles);
const withoutFix = sweepLineage(allFiles.filter((f) => f !== FIX_MIGRATION));

function grantsOf(grants: Grants, name: string): Set<string> {
  // União de todas as sobrecargas do nome: qualquer sobrecarga chamável
  // por um papel conta como exposição desse papel.
  const keys = [...grants.keys()].filter((k) => k.startsWith(`public.${name}(`));
  expect(keys.length, name).toBeGreaterThan(0);
  const union = new Set<string>();
  for (const key of keys) {
    for (const role of grants.get(key)!) union.add(role);
  }
  return union;
}

const SERVICE_ONLY = [
  "aggregate_daily_metrics",
  "notify_upcoming_dpo_deadlines",
  "work_opportunity_expiration_hours",
];
const ORPHAN_TRIGGERS = ["check_territorial_group_member", "validate_post_location"];
const SLUG_HELPERS = ["generate_unique_slug", "communication_slugify"];

describe("banco: grants de EXECUTE residuais (onda 26)", () => {
  it("a varredura enxerga a linhagem (não é verde vazio)", () => {
    const publics = [...withFix.keys()].filter((k) => k.startsWith("public."));
    expect(publics.length).toBeGreaterThan(350);
    for (const name of [...SERVICE_ONLY, ...ORPHAN_TRIGGERS, ...SLUG_HELPERS]) {
      expect(grantsOf(withFix, name), name).toBeDefined();
    }
  });

  it("vermelho-antes: sem a migration da onda, o resíduo está aberto", () => {
    for (const name of SERVICE_ONLY) {
      const grants = grantsOf(withoutFix, name);
      expect(grants.has("public"), name).toBe(true);
      expect(grants.has("anon"), name).toBe(true);
      expect(grants.has("authenticated"), name).toBe(true);
    }
    for (const name of ORPHAN_TRIGGERS) {
      const grants = grantsOf(withoutFix, name);
      expect(grants.has("anon"), name).toBe(true);
      expect(grants.has("authenticated"), name).toBe(true);
      expect(grants.has("service_role"), name).toBe(true);
    }
    for (const name of SLUG_HELPERS) {
      const grants = grantsOf(withoutFix, name);
      expect(grants.has("public"), name).toBe(true);
      expect(grants.has("anon"), name).toBe(true);
    }
  });

  it("internos sem desenho de navegador ficam só com service_role", () => {
    for (const name of SERVICE_ONLY) {
      const grants = grantsOf(withFix, name);
      expect(grants.has("public"), name).toBe(false);
      expect(grants.has("anon"), name).toBe(false);
      expect(grants.has("authenticated"), name).toBe(false);
      expect(grants.has("service_role"), name).toBe(true);
    }
  });

  it("funções de trigger órfãs não têm EXECUTE direto de nenhum papel de app", () => {
    for (const name of ORPHAN_TRIGGERS) {
      const grants = grantsOf(withFix, name);
      for (const role of ["public", "anon", "authenticated", "service_role"]) {
        expect(grants.has(role), `${name}:${role}`).toBe(false);
      }
    }
  });

  it("helpers de slug perdem PUBLIC/anon e preservam authenticated", () => {
    for (const name of SLUG_HELPERS) {
      const grants = grantsOf(withFix, name);
      expect(grants.has("public"), name).toBe(false);
      expect(grants.has("anon"), name).toBe(false);
      expect(grants.has("authenticated"), name).toBe(true);
      expect(grants.has("service_role"), name).toBe(true);
    }
  });

  it("a migration da onda é só os 7 REVOKEs declarados", () => {
    const sql = readMigration(FIX_MIGRATION);
    const revokes = [...sql.matchAll(/REVOKE\s+EXECUTE\s+ON\s+FUNCTION\s+(public\.[\w]+)\s*\(([^)]*)\)\s*FROM\s+([^;]+);/gi)].map(
      (m) => `${m[1].toLowerCase()}(${argTypes(m[2])}) <- ${parseRoles(m[3]).sort().join(",")}`,
    );
    expect(revokes.sort()).toEqual(
      [
        "public.aggregate_daily_metrics(date) <- anon,authenticated,public",
        "public.check_territorial_group_member() <- anon,authenticated,public,service_role",
        "public.communication_slugify(text) <- anon,public",
        "public.generate_unique_slug(text) <- anon,public",
        "public.notify_upcoming_dpo_deadlines() <- anon,authenticated,public",
        "public.validate_post_location() <- anon,authenticated,public,service_role",
        "public.work_opportunity_expiration_hours(work_opportunity_type) <- anon,authenticated,public",
      ].sort(),
    );
    const codeOnly = sql
      .split("\n")
      .filter((line) => !line.trimStart().startsWith("--"))
      .join("\n");
    expect(/\bGRANT\b/i.test(codeOnly)).toBe(false);
    expect(/CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION/i.test(codeOnly)).toBe(false);
    expect(/DROP\s+FUNCTION/i.test(codeOnly)).toBe(false);
  });

  it("RPCs com desenho de navegador seguem intactas", () => {
    const anonReads = [
      "check_delivery_eligibility",
      "get_public_business_snapshot_by_slug",
      "get_public_gastronomy_snapshot_by_slug",
      "get_active_promotions",
      "get_recent_gastronomy_activities",
      "search_entities_by_radius",
      "calculate_distance_meters",
      "track_analytics_event",
    ];
    for (const name of anonReads) {
      expect(grantsOf(withFix, name).has("anon"), name).toBe(true);
    }
    const authenticatedFlows = [
      "create_community_issue",
      "get_analytics_metrics",
      "get_recent_analytics_events",
      "toggle_business_recommendation",
      "education_jsonb_array_allowed",
    ];
    for (const name of authenticatedFlows) {
      expect(grantsOf(withFix, name).has("authenticated"), name).toBe(true);
    }
    expect(grantsOf(withFix, "create_community_issue").has("anon")).toBe(false);
  });
});
