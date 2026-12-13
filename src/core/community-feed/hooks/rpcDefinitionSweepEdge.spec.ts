import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

const MIGRATION = "20261212672000_reconcile_get_email_by_username.sql";
const migrationSql = read(`supabase/migrations/${MIGRATION}`);
const hardeningSql = read(
  "supabase/migrations/20260707103853_harden_username_auth_rpc_surface.sql",
);
const loginFunction = read("supabase/functions/auth-username-login/index.ts");

// Onda 13 — varredura de RPCs das Edge Functions x banco.
// A onda 12 travou a varredura de src/; esta estende a mesma trava para
// supabase/functions: nomes chamados via .rpc('...') literal, via mapas
// ACTION_TO_RPC dos brokers e via o ternário de track-public-view, contra
// as definições de supabase/migrations. O conjunto ausente é exatamente a
// dívida declarada: o par de históricos do motorista (G73/G74), cuja
// definição existe desenhada e testada apenas em
// docs/09-reference/migrations-pending — promover a fila pendente é ato
// deliberado com preflight (README da pasta), não reconciliação.

const RPC_CALL_PATTERN = /\.rpc\(\s*['"]([a-z0-9_]+)['"]/g;
const RPC_DYNAMIC_PATTERN = /\.rpc\(\s*[A-Za-z_$]/g;
const ACTION_MAP_PATTERN = /ACTION_TO_RPC\s*=\s*\{([\s\S]*?)\}\s*as const/g;
const MAP_VALUE_PATTERN = /:\s*"([a-z0-9_]+)"/g;
const TERNARY_BRANCH_PATTERN = /\?\s*"([a-z0-9_]+)"|:\s*"([a-z0-9_]+)"/g;
const RPC_DEF_PATTERN =
  /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:public\.|private\.)?"?([a-z0-9_]+)"?\s*\(/gi;

function listEdgeSources(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__") continue;
      out.push(...listEdgeSources(path));
      continue;
    }
    if (!/\.ts$/.test(entry.name)) continue;
    if (/\.(spec|test)\.ts$/.test(entry.name)) continue;
    out.push(path);
  }
  return out;
}

function collectDynamicNames(text: string, into: Set<string>): void {
  ACTION_MAP_PATTERN.lastIndex = 0;
  for (const block of text.matchAll(ACTION_MAP_PATTERN)) {
    MAP_VALUE_PATTERN.lastIndex = 0;
    for (const value of block[1].matchAll(MAP_VALUE_PATTERN)) {
      into.add(value[1]);
    }
  }
  const fnIndex = text.indexOf("const functionName =");
  if (fnIndex >= 0) {
    const end = text.indexOf(";", fnIndex);
    const slice = text.slice(fnIndex, end);
    // Só os ramos do ternário (? "rpc" / : "rpc") — as strings comparadas
    // com entityType ("business"/"professional") não são nomes de RPC.
    TERNARY_BRANCH_PATTERN.lastIndex = 0;
    for (const value of slice.matchAll(TERNARY_BRANCH_PATTERN)) {
      into.add(value[1] ?? value[2]);
    }
  }
}

function collectEdgeCalledRpcs(): {
  called: Map<string, string[]>;
  dynamicNames: Set<string>;
  dynamicSites: string[];
} {
  const called = new Map<string, string[]>();
  const dynamicNames = new Set<string>();
  const dynamicSites: string[] = [];
  for (const file of listEdgeSources("supabase/functions")) {
    const text = read(file);
    RPC_CALL_PATTERN.lastIndex = 0;
    for (const match of text.matchAll(RPC_CALL_PATTERN)) {
      const files = called.get(match[1]) ?? [];
      files.push(file);
      called.set(match[1], files);
    }
    collectDynamicNames(text, dynamicNames);
    RPC_DYNAMIC_PATTERN.lastIndex = 0;
    if (RPC_DYNAMIC_PATTERN.test(text)) dynamicSites.push(file);
  }
  for (const name of dynamicNames) {
    if (!called.has(name)) called.set(name, ["(despacho dinâmico)"]);
  }
  return { called, dynamicNames, dynamicSites: dynamicSites.sort() };
}

function collectDefinedFrom(dir: string): Map<string, string[]> {
  const defined = new Map<string, string[]>();
  for (const file of readdirSync(dir)) {
    if (!file.endsWith(".sql")) continue;
    const text = read(join(dir, file));
    RPC_DEF_PATTERN.lastIndex = 0;
    for (const match of text.matchAll(RPC_DEF_PATTERN)) {
      const name = match[1].toLowerCase();
      const files = defined.get(name) ?? [];
      files.push(file);
      defined.set(name, files);
    }
  }
  return defined;
}

// Dívida declarada: o par G73/G74 é chamado pelo broker mobility-rpc mas
// só é definido na fila de migrations pendentes. Promover a fila é ato
// deliberado (README de migrations-pending: preflight, ordem e risco por
// arquivo; a G73 também altera POLICY de ride_requests). Quando a
// promoção acontecer, estes testes falham e a dívida sai da lista.
const PENDING_ONLY = [
  "mobility_get_driver_earnings_history",
  "mobility_get_driver_ride_history",
];

const DYNAMIC_SITES = [
  "supabase/functions/admin-communication-rpc/index.ts",
  "supabase/functions/admin-notifications-rpc/index.ts",
  "supabase/functions/admin-pricing-rpc/index.ts",
  "supabase/functions/communication-rpc/index.ts",
  "supabase/functions/track-public-view/index.ts",
];

describe("varredura de RPCs das Edge Functions x banco (onda 13)", () => {
  it(
    "toda RPC chamada pelas Edge Functions tem definição na linhagem, exceto a dívida pendente declarada",
    () => {
      const { called } = collectEdgeCalledRpcs();
      const defined = collectDefinedFrom("supabase/migrations");
      expect(called.size).toBeGreaterThan(100);
      const missing = [...called.keys()]
        .filter((name) => !defined.has(name))
        .sort();
      expect(missing).toEqual(PENDING_ONLY);
    },
    180_000,
  );

  it(
    "a dívida segue localizada: o par G73/G74 só é definido nos arquivos pendentes certos",
    () => {
      const pending = collectDefinedFrom(
        "docs/09-reference/migrations-pending",
      );
      expect(pending.get("mobility_get_driver_ride_history")).toEqual([
        "20260911152000_redact_driver_history_and_derive_feedback_targets_g73.sql",
      ]);
      expect(pending.get("mobility_get_driver_earnings_history")).toEqual([
        "20260911160000_server_owned_driver_earnings_read_model_g74.sql",
      ]);
    },
    180_000,
  );

  it(
    "os sites de despacho dinâmico são exatamente os 5 conhecidos e todos os nomes despachados são definidos",
    () => {
      const { dynamicNames, dynamicSites } = collectEdgeCalledRpcs();
      expect(dynamicSites).toEqual(DYNAMIC_SITES);
      expect(dynamicNames.size).toBeGreaterThan(10);
      const defined = collectDefinedFrom("supabase/migrations");
      for (const name of dynamicNames) {
        expect(defined.has(name), name).toBe(true);
      }
    },
    180_000,
  );

  it(
    "get_email_by_username é definida exatamente uma vez, nesta migration",
    () => {
      const defined = collectDefinedFrom("supabase/migrations");
      expect(defined.get("get_email_by_username")).toEqual([MIGRATION]);
    },
    180_000,
  );

  it("get_email_by_username: contrato dos tipos gerados e fonte profiles.username -> auth.users", () => {
    expect(migrationSql).toContain(
      "CREATE OR REPLACE FUNCTION public.get_email_by_username(p_username TEXT)",
    );
    expect(migrationSql).toContain("RETURNS TEXT");
    expect(migrationSql).toContain("SECURITY DEFINER");
    expect(migrationSql).toContain("SET search_path = pg_catalog, pg_temp");
    expect(migrationSql).toContain("FROM public.profiles AS p");
    expect(migrationSql).toContain("JOIN auth.users AS u ON u.id = p.user_id");
    expect(migrationSql).toContain(
      "lower(p.username) = lower(btrim(p_username))",
    );
    expect(migrationSql).toContain("btrim(COALESCE(p_username, '')) <> ''");
  });

  it("get_email_by_username: ACL final é service_role apenas, igual à migration de hardening", () => {
    expect(migrationSql).toContain(
      "REVOKE ALL ON FUNCTION public.get_email_by_username(TEXT) FROM PUBLIC",
    );
    expect(migrationSql).toContain(
      "REVOKE ALL ON FUNCTION public.get_email_by_username(TEXT) FROM anon",
    );
    expect(migrationSql).toContain(
      "REVOKE ALL ON FUNCTION public.get_email_by_username(TEXT) FROM authenticated",
    );
    expect(migrationSql).toContain(
      "GRANT EXECUTE ON FUNCTION public.get_email_by_username(TEXT) TO service_role",
    );
    expect(migrationSql).not.toContain("TO anon");
    expect(migrationSql).not.toContain("TO authenticated");
    // A migration de hardening de 2026-07-07 segue na linhagem e passa a
    // ser reafirmação: o estado final dela é o estado de nascimento aqui.
    expect(hardeningSql).toContain("p.proname = 'get_email_by_username'");
  });

  it("o chamador segue sendo o broker com service_role, nunca o navegador", () => {
    expect(loginFunction).toContain('rpc("get_email_by_username"');
    expect(loginFunction).toContain("p_username: username");
    expect(loginFunction).toContain(
      "The browser never calls get_email_by_username",
    );
  });
});
