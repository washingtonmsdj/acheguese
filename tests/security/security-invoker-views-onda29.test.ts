import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// Onda 29: próxima classe do relatório geral de segurança após prazos
// (ondas 17–24), search_path de DEFINER (25) e grants de EXECUTE
// (26–27) — views `public` executando como SECURITY DEFINER
// (security_invoker <> true), classe "Security Definer View" do
// Security Advisor. View sem security_invoker roda com os privilégios
// do dono e contorna a RLS das tabelas-base para qualquer papel com
// SELECT na view.
//
// A linhagem já tratou a classe em 20260706102000 (19 views via
// ALTER VIEW ... SET), mas 4 views operacionais de abril/2026 ficaram
// de fora: accounts_awaiting_purge, accounts_ready_for_purge (leem
// user_deletion_schedule + email de auth.users), dpo_requests_pending_
// overdue (SELECT * de dpo_requests) e dpo_requests_stats.
//
// A varredura reconstrói o estado vigente de cada view da linhagem
// (CREATE/DROP/ALTER ... SET/RESET em ordem; CREATE OR REPLACE
// preserva as reloptions vigentes salvo WITH explícito — semântica do
// Postgres; ALTER ... IF EXISTS sobre view inexistente é no-op) e
// exige: toda view vigente é security_invoker = true, sem exceção.
// (public_business_search, que já foi a fronteira DEFINER deliberada,
// não é mais view: 20260826003019 a substituiu por tabela read-model
// com RLS própria.)

const MIGRATIONS_ROOT = "supabase/migrations";
const FIX_MIGRATION =
  "20261212550000_set_security_invoker_on_dpo_and_purge_views.sql";

const migrationFiles = readdirSync(MIGRATIONS_ROOT)
  .filter((name) => name.endsWith(".sql"))
  .sort();
const readMigration = (name: string) =>
  readFileSync(join(MIGRATIONS_ROOT, name), "utf8");

type ViewState = {
  invoker: boolean | null;
  barrier: boolean | null;
};

function stripComments(sql: string): string {
  return sql.replace(/--[^\n]*/g, "");
}

function balancedParens(
  sql: string,
  openIndex: number,
): { body: string; end: number } {
  let depth = 0;
  for (let i = openIndex; i < sql.length; i += 1) {
    if (sql[i] === "(") depth += 1;
    if (sql[i] === ")") {
      depth -= 1;
      if (depth === 0) return { body: sql.slice(openIndex + 1, i), end: i };
    }
  }
  return { body: sql.slice(openIndex + 1), end: sql.length };
}

function parseOptions(body: string): ViewState {
  const state: ViewState = { invoker: null, barrier: null };
  const invoker = body.match(/security_invoker\s*=\s*(true|false)/i);
  if (invoker) state.invoker = invoker[1].toLowerCase() === "true";
  const barrier = body.match(/security_barrier\s*=\s*(true|false)/i);
  if (barrier) state.barrier = barrier[1].toLowerCase() === "true";
  return state;
}

function viewKey(raw: string): string {
  const clean = raw.trim().replace(/"/g, "");
  return clean.includes(".") ? clean.toLowerCase() : `public.${clean.toLowerCase()}`;
}

function sweepMigrations(exclude: string[] = []): {
  views: Map<string, ViewState>;
  phantomSets: Set<string>;
} {
  const views = new Map<string, ViewState>();
  const phantomSets = new Set<string>();
  for (const file of migrationFiles) {
    if (exclude.includes(file)) continue;
    const sql = stripComments(readMigration(file));
    type Event = { at: number; run: () => void };
    const events: Event[] = [];

    for (const m of sql.matchAll(
      /CREATE\s+(?:OR\s+REPLACE\s+)?VIEW\s+([a-zA-Z0-9_."]+)([\s\S]{0,400}?)\bAS\b/gi,
    )) {
      const at = m.index ?? 0;
      const key = viewKey(m[1]);
      const between = m[2] ?? "";
      events.push({
        at,
        run: () => {
          const previous = views.get(key) ?? { invoker: null, barrier: null };
          const next: ViewState = { ...previous };
          const withMatch = between.match(/\bWITH\s*\(/i);
          if (withMatch && withMatch.index !== undefined) {
            const open = between.indexOf("(", withMatch.index);
            const parsed = parseOptions(balancedParens(between, open).body);
            if (parsed.invoker !== null) next.invoker = parsed.invoker;
            if (parsed.barrier !== null) next.barrier = parsed.barrier;
          }
          views.set(key, next);
        },
      });
    }
    for (const m of sql.matchAll(
      /DROP\s+VIEW\s+(?:IF\s+EXISTS\s+)?([a-zA-Z0-9_."]+?)\s*(?:CASCADE|RESTRICT)?\s*;/gi,
    )) {
      const at = m.index ?? 0;
      const key = viewKey(m[1]);
      events.push({ at, run: () => views.delete(key) });
    }
    for (const m of sql.matchAll(
      /ALTER\s+VIEW\s+(?:IF\s+EXISTS\s+)?([a-zA-Z0-9_."]+?)\s+SET\s*\(\s*security_invoker\s*=\s*(true|false)\s*\)/gi,
    )) {
      const at = m.index ?? 0;
      const key = viewKey(m[1]);
      const value = m[2].toLowerCase() === "true";
      events.push({
        at,
        run: () => {
          const current = views.get(key);
          if (current) current.invoker = value;
          else phantomSets.add(key);
        },
      });
    }
    for (const m of sql.matchAll(
      /ALTER\s+VIEW\s+(?:IF\s+EXISTS\s+)?([a-zA-Z0-9_."]+?)\s+RESET\s*\(\s*security_invoker\s*\)/gi,
    )) {
      const at = m.index ?? 0;
      const key = viewKey(m[1]);
      events.push({
        at,
        run: () => {
          const current = views.get(key);
          if (current) current.invoker = null;
        },
      });
    }
    for (const event of events.sort((a, b) => a.at - b.at)) event.run();
  }
  return { views, phantomSets };
}

const TARGETS = [
  "public.accounts_awaiting_purge",
  "public.accounts_ready_for_purge",
  "public.dpo_requests_pending_overdue",
  "public.dpo_requests_stats",
];

// Inventário classificado completo das views vigentes da linhagem.
// View nova entra na trava e precisa ser classificada (invoker ou
// fronteira deliberada) antes de a suíte voltar a passar.
const CLASSIFIED_VIEWS = [
  "public.accounts_awaiting_purge",
  "public.accounts_ready_for_purge",
  "public.active_user_consents",
  "public.addresses_public",
  "public.admin_pending_comment_reports",
  "public.admin_pending_post_reports",
  "public.analytics_kpis",
  "public.community_alerts_public",
  "public.dpo_requests_pending_overdue",
  "public.dpo_requests_stats",
  "public.function_audit_stats",
  "public.gastronomy_profiles_with_niche_info",
  "public.personal_social_profiles",
  "public.pii_access_stats",
  "public.public_professional_search",
  "public.public_profiles",
  "public.public_work_opportunity_search",
  "public.territory_aliases",
  "public.user_companies",
  "public.user_organizations",
  "public.user_professional_profiles",
  "public.work_opportunity_match_candidates",
];

// Views nomeadas nos endurecimentos de julho/G5 que NÃO têm CREATE na
// linhagem: existem só no banco vivo (drift de painel, mesma família
// das 9 tabelas da comunidade onda 14). Os ALTERs sobre elas são
// no-op na linhagem; o registro fica aqui para a integração conferir
// no ambiente alvo.
const LIVE_ONLY_SET_TARGETS = [
  "public.community_issues_public",
  "public.driver_complete_profile",
  "public.locations_coordinates_status",
  "public.public_profile_links",
];

describe("onda 29 — views public sem security_invoker", () => {
  const { views, phantomSets } = sweepMigrations();

  it("inventário de views vigentes é exatamente o classificado", () => {
    expect([...views.keys()].sort()).toEqual([...CLASSIFIED_VIEWS].sort());
  });

  it("toda view vigente é security_invoker, sem exceção", () => {
    for (const [key, state] of views) {
      expect(state.invoker, key).toBe(true);
    }
  });

  it("public_business_search não é mais view (read-model com RLS desde 20260826003019)", () => {
    expect(views.has("public.public_business_search")).toBe(false);
    const readModel = readMigration(
      "20260826003019_replace_public_business_search_with_read_model.sql",
    );
    expect(readModel).toMatch(
      /DROP\s+VIEW\s+IF\s+EXISTS\s+public\.public_business_search/i,
    );
    expect(readModel).toMatch(
      /CREATE\s+TABLE\s+public\.public_business_search/i,
    );
    expect(readModel).toMatch(
      /ALTER\s+TABLE\s+public\.public_business_search\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/i,
    );
  });

  it("os 4 alvos da onda eram DEFINER antes da correção (vermelho-antes)", () => {
    const before = sweepMigrations([FIX_MIGRATION]).views;
    for (const target of TARGETS) {
      expect(before.get(target)?.invoker, target).not.toBe(true);
    }
    for (const target of TARGETS) {
      expect(views.get(target)?.invoker, target).toBe(true);
    }
  });

  it("a migration da onda contém só os 4 ALTER VIEW declarados", () => {
    const sql = stripComments(readMigration(FIX_MIGRATION));
    const alters = sql.match(/ALTER\s+VIEW[^;]+;/gi) ?? [];
    expect(alters).toHaveLength(4);
    for (const target of TARGETS) {
      const name = target.replace("public.", "");
      expect(sql).toMatch(
        new RegExp(
          `ALTER\\s+VIEW\\s+IF\\s+EXISTS\\s+public\\.${name}\\s+SET\\s*\\(\\s*security_invoker\\s*=\\s*true\\s*\\)`,
          "i",
        ),
      );
    }
    expect(sql).not.toMatch(/\b(CREATE|DROP|GRANT|REVOKE|INSERT|UPDATE|DELETE)\b/i);
  });

  it("as tabelas-base dos alvos têm RLS com policies de dono/admin", () => {
    const deletion = readMigration(
      "20260419150002_create_user_deletion_schedule.sql",
    );
    const dpo = readMigration("20260419150003_create_dpo_requests.sql");
    expect(deletion).toMatch(
      /ALTER\s+TABLE\s+user_deletion_schedule\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/i,
    );
    expect(deletion).toMatch(/CREATE\s+POLICY\s+"Admins view all deletion schedules"/i);
    expect(dpo).toMatch(
      /ALTER\s+TABLE\s+dpo_requests\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/i,
    );
    expect(dpo).toMatch(/CREATE\s+POLICY\s+"Admins manage all DPO requests"/i);
  });

  it("SETs sobre views sem CREATE na linhagem são só os 4 drift conhecidos", () => {
    expect([...phantomSets].sort()).toEqual([...LIVE_ONLY_SET_TARGETS].sort());
  });
});
