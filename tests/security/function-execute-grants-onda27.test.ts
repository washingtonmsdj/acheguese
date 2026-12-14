import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// Onda 27: classificação completa das funções public executáveis por
// papéis de navegador fora do inventário antigo (ondas 25/26).
// Auditoria sobre o mesmo modelo de varredura da onda 26: das 123
// abertas após a onda 26, 121 têm desenho provado (chamador real no
// cliente/Edge e/ou contrato explícito de criação — GRANT declarado,
// boundary pública documentada ou migration de contrato deliberada).
// Resíduo real: 2 funções em que o papel PUBLIC (EXECUTE para qualquer
// papel, presente ou futuro) excede o desenho declarado:
//   - get_profile_by_slug(text): a criação declara anon+authenticated
//     ("para URLs públicas"); o PUBLIC é o default da era 1.
//   - rpc_get_location_descendants_ids(uuid): a postcondition G5
//     afirma anon+authenticated+service_role; o PUBLIC é o default
//     da era 2. A correção declara os dois papéis e revoga o PUBLIC.
// Esta trava congela o inventário classificado: função nova que ganhe
// EXECUTE de navegador quebra aqui até ser classificada, e os dois
// fechamentos não podem reabrir em silêncio.

const MIGRATIONS_ROOT = "supabase/migrations";
const FIX_MIGRATION =
  "20261212674000_narrow_public_execute_to_declared_roles.sql";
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
  const keys = [...grants.keys()].filter((k) => k.startsWith(`public.${name}(`));
  expect(keys.length, name).toBeGreaterThan(0);
  const union = new Set<string>();
  for (const key of keys) {
    for (const role of grants.get(key)!) union.add(role);
  }
  return union;
}

function browserOpenNames(grants: Grants): string[] {
  const names = new Set<string>();
  for (const [key, roles] of grants) {
    if (!key.startsWith("public.")) continue;
    if (roles.has("anon") || roles.has("authenticated") || roles.has("public")) {
      names.add(key.slice("public.".length, key.indexOf("(")));
    }
  }
  return [...names].sort();
}

// Inventário classificado na onda 27 (pós-ondas 25/26): toda função
// public executável por papel de navegador tem desenho provado.
const CLASSIFIED_OPEN = [
  "admin_update_ad_campaign_state",
  "apply_business_profile_correction",
  "apply_community_user_moderation_action",
  "apply_trust_admin_actions",
  "block_classified_conversation",
  "calculate_distance_meters",
  "can_channel_publish_in_location",
  "cast_community_poll_vote",
  "check_delivery_eligibility",
  "communication_slugify",
  "count_lost_found_posts_by_type",
  "create_business_direct_thread",
  "create_business_profile_correction",
  "create_business_profile_report",
  "create_classified_conversation",
  "create_classified_report",
  "create_community_issue",
  "create_post_with_poll",
  "create_review_report",
  "create_ride_report",
  "create_vaga_report",
  "current_user_has_password",
  "delete_profile_review",
  "education_jsonb_array_allowed",
  "find_similar_lost_found_posts",
  "generate_unique_slug",
  "get_active_promotions",
  "get_analytics_metrics",
  "get_community_alert_admin_stats",
  "get_community_issue_admin_stats",
  "get_community_moderation_stats",
  "get_community_poll_for_post",
  "get_community_rpc_operational_metrics",
  "get_community_rpc_slo_status",
  "get_current_account_deletion_status",
  "get_current_notification_preferences",
  "get_current_review_helpfulness",
  "get_current_trust_policy_decision",
  "get_current_user_business_favorite_ids",
  "get_current_user_business_favorites",
  "get_delivery_areas_summary",
  "get_featured_menu_items",
  "get_next_opening_time",
  "get_professional_trust_reputation",
  "get_profile_by_slug",
  "get_profile_review_stats",
  "get_public_business_snapshot_by_slug",
  "get_public_gastronomy_snapshot_by_slug",
  "get_recent_analytics_events",
  "get_recent_gastronomy_activities",
  "get_review_aggregates_admin",
  "get_ride_rating_summary",
  "has_current_active_ban",
  "is_business_open_now",
  "is_business_recommended",
  "is_current_user_business_favorite",
  "list_business_direct_messages",
  "list_business_direct_thread_previews",
  "list_business_profile_correction_queue",
  "list_classified_conversation_previews",
  "list_community_alert_audit",
  "list_community_groups_page",
  "list_community_issue_audit",
  "list_community_social_audit_events",
  "list_federated_moderation_queue",
  "list_group_message_reaction_state",
  "list_profile_access_members",
  "list_public_education_districts",
  "list_public_education_profiles",
  "list_ride_chat_summaries",
  "list_trust_admin_actions_admin",
  "list_trust_events_admin",
  "mark_best_answer",
  "mark_business_direct_thread_read",
  "mark_classified_messages_read",
  "mark_current_user_notifications_as_read",
  "moderate_business_profile_report",
  "moderate_classified_conversation",
  "moderate_classified_report",
  "moderate_review_report",
  "moderate_ride_report",
  "moderate_vaga_report",
  "mutate_community_alert",
  "mutate_community_issue",
  "patch_current_notification_preferences",
  "patch_current_user_business_favorite",
  "profile_public_territory_projection",
  "remove_entity_coverage",
  "replace_entity_coverage",
  "report_business_direct_thread",
  "report_classified_comment",
  "report_classified_conversation",
  "report_classified_message",
  "request_ad_campaign",
  "request_profile_verification",
  "resolve_business_profile_correction",
  "review_community_content_reports",
  "review_trust_events_admin",
  "rpc_get_location_descendants_ids",
  "rpc_match_district_by_point",
  "search_entities_by_bounds",
  "search_entities_by_radius",
  "search_entities_hybrid",
  "send_business_direct_message",
  "send_classified_message",
  "set_business_direct_thread_blocked",
  "set_current_user_business_favorite",
  "set_review_helpfulness",
  "submit_classified_trust_feedback",
  "submit_order_trust_feedback",
  "submit_professional_engagement_review",
  "submit_ride_rating",
  "submit_ride_trust_feedback",
  "submit_work_opportunity_feedback",
  "toggle_business_recommendation",
  "toggle_community_issue_support",
  "toggle_group_message_like",
  "toggle_question_answer_like",
  "track_analytics_event",
  "update_entity_coverage_status",
  "upsert_entity_coverage",
  "upsert_profile_review",
];

// Classificação das 12 funções do inventário sem chamador no
// cliente/Edge (só aparecem em types.generated.ts; conferido em
// src/ + supabase/functions). Nenhum grant é revogado aqui: é o
// mapa para a decisão futura de cada família.
// - helper-interno: chamada por outra função/trigger no banco; o
//   EXECUTE de navegador não é o caminho de uso.
// - wrapper-publico: boundary public que delega para private.*;
//   desenho de RPC intencional, ainda sem chamador no cliente.
// - boundary-publica-declarada: security-authority public-rpc ou
//   contrato de criação explícito, ainda sem chamador no cliente.
const NO_CLIENT_CALLER_CLASSIFIED: Record<string, string> = {
  apply_community_user_moderation_action: "wrapper-publico",
  communication_slugify: "helper-interno",
  count_lost_found_posts_by_type: "boundary-publica-declarada",
  education_jsonb_array_allowed: "helper-interno",
  find_similar_lost_found_posts: "boundary-publica-declarada",
  generate_unique_slug: "helper-interno",
  get_active_promotions: "boundary-publica-declarada",
  get_featured_menu_items: "boundary-publica-declarada",
  get_profile_by_slug: "boundary-publica-declarada",
  moderate_business_profile_report: "wrapper-publico",
  profile_public_territory_projection: "helper-interno",
  submit_professional_engagement_review: "boundary-publica-declarada",
};

describe("banco: classificação de grants de EXECUTE (onda 27)", () => {
  it("a varredura enxerga a linhagem (não é verde vazio)", () => {
    const publics = [...withFix.keys()].filter((k) => k.startsWith("public."));
    expect(publics.length).toBeGreaterThan(350);
    expect(grantsOf(withFix, "get_profile_by_slug")).toBeDefined();
    expect(grantsOf(withFix, "rpc_get_location_descendants_ids")).toBeDefined();
  });

  it("inventário aberto é exatamente o classificado (nada novo sem classificar)", () => {
    expect(browserOpenNames(withFix)).toEqual(CLASSIFIED_OPEN);
  });

  it("vermelho-antes: sem a migration da onda, os 2 resíduos têm PUBLIC", () => {
    expect(grantsOf(withoutFix, "get_profile_by_slug").has("public")).toBe(true);
    const desc = grantsOf(withoutFix, "rpc_get_location_descendants_ids");
    expect(desc.has("public")).toBe(true);
    expect(desc.has("anon")).toBe(false);
    expect(desc.has("authenticated")).toBe(false);
  });

  it("get_profile_by_slug: PUBLIC revogado, desenho declarado preservado", () => {
    const grants = grantsOf(withFix, "get_profile_by_slug");
    expect(grants.has("public")).toBe(false);
    expect(grants.has("anon")).toBe(true);
    expect(grants.has("authenticated")).toBe(true);
    expect(grants.has("service_role")).toBe(true);
  });

  it("rpc_get_location_descendants_ids: PUBLIC vira anon+authenticated declarados", () => {
    const grants = grantsOf(withFix, "rpc_get_location_descendants_ids");
    expect(grants.has("public")).toBe(false);
    expect(grants.has("anon")).toBe(true);
    expect(grants.has("authenticated")).toBe(true);
    expect(grants.has("service_role")).toBe(true);
  });

  it("a migration da onda é só o REVOKE/GRANT declarados", () => {
    const sql = readMigration(FIX_MIGRATION);
    const codeOnly = sql
      .split("\n")
      .filter((line) => !line.trimStart().startsWith("--"))
      .join("\n");
    const statements = codeOnly
      .split(";")
      .map((s) => s.replace(/\s+/g, " ").trim().toLowerCase())
      .filter(Boolean)
      .sort();
    expect(statements).toEqual(
      [
        "revoke execute on function public.get_profile_by_slug(text) from public",
        "revoke execute on function public.rpc_get_location_descendants_ids(uuid) from public",
        "grant execute on function public.rpc_get_location_descendants_ids(uuid) to anon, authenticated",
      ].sort(),
    );
    expect(/CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION/i.test(codeOnly)).toBe(false);
    expect(/DROP\s+FUNCTION/i.test(codeOnly)).toBe(false);
  });

  it("12 sem chamador no cliente estão classificadas e seguem no inventário", () => {
    const names = Object.keys(NO_CLIENT_CALLER_CLASSIFIED).sort();
    expect(names.length).toBe(12);
    for (const name of names) {
      expect(CLASSIFIED_OPEN, name).toContain(name);
      expect(browserOpenNames(withFix), name).toContain(name);
    }
  });

  it("desenhos provados seguem intactos (amostra por família)", () => {
    // Boundary pública documentada de perfil (security-authority public-rpc).
    expect(grantsOf(withFix, "profile_public_territory_projection").has("anon")).toBe(true);
    // Leituras públicas com chamador real.
    for (const name of [
      "list_public_education_profiles",
      "get_profile_review_stats",
      "get_community_poll_for_post",
      "list_community_groups_page",
      "rpc_match_district_by_point",
    ]) {
      expect(grantsOf(withFix, name).has("anon"), name).toBe(true);
    }
    // Fluxos authenticated com contrato explícito de criação.
    for (const name of [
      "moderate_business_profile_report",
      "moderate_review_report",
      "submit_professional_engagement_review",
      "apply_community_user_moderation_action",
      "can_channel_publish_in_location",
      "create_classified_report",
      "send_classified_message",
      "submit_ride_rating",
    ]) {
      expect(grantsOf(withFix, name).has("authenticated"), name).toBe(true);
    }
  });
});
