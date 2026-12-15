import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// Onda 30: auditoria de RLS/policies — a classe que faltava no
// relatório geral de segurança depois de prazos (17–24), search_path
// de DEFINER (25), grants de EXECUTE (26–27) e views DEFINER (29).
// Classes do Security Advisor cobertas aqui, pelo modelo de
// linhagem: "RLS not enabled" (tabela public sem RLS), "RLS enabled
// but no policies" e "RLS policy always true" (USING/WITH CHECK
// sempre verdadeiros — inclusive por OMISSÃO: no Postgres, USING
// omitido vale true e WITH CHECK omitido herda o USING).
//
// Resultado da auditoria (824 migrations, 218 tabelas public
// vigentes, 471 policies vigentes): nenhuma tabela public sem RLS;
// nenhuma policy de escrita sempre-verdadeira pra papéis de
// navegador (as INSERT sem USING da linhagem carregam WITH CHECK
// restritivo — dono/admin/helper — conferido um a um); as 14
// policies de LEITURA sempre-verdadeiras são conteúdo público por
// desenho (vitrine de empresas, comunidade, território); as 15
// tabelas com RLS e zero policies são fail-closed deliberado
// (hardening que removeu a policy, remoção de policy redundante de
// service_role — que bypassa RLS — ou tabela server-owned desde o
// nascimento). Esta trava congela o inventário classificado
// completo: tabela/policy nova nas classes auditadas quebra a suíte
// até ser classificada.
//
// Fidelidade do modelo (declarada, igual às ondas 25–29):
// - O único RENAME de tabela da linhagem (community_posts ->
//   community_questions, 20260421120000) é condicional dentro de
//   bloco DO (IF EXISTS/NOT EXISTS) e a linhagem posterior segue
//   operando community_posts: não é declaração incondicional e NÃO
//   é aplicado ao modelo.
// - Os loops dinâmicos DROP POLICY via pg_policies (EXECUTE
//   format('DROP POLICY %I ON ...') sobre SELECT em pg_policies,
//   com tablename literal, IN (...) ou FOREACH ARRAY) são aplicados
//   na posição do arquivo: derrubam 46 policies do modelo, das
//   quais 44 eram fantasmas no inventário anterior (512 -> 468;
//   7 select-true e trust_events/trust_admin_actions sem policy
//   saem das listas antigas). Loop novo em padrão não parseado
//   quebra a suíte (dynamicUnparsed) até ser modelado.
// - Os drops dinâmicos das migrations de dedupe de policies
//   (20260818...) são aplicados a partir das tuplas
//   (tabela, drop, keep) dos próprios arquivos: 5 casam com o
//   modelo; 5 não casam (artefato de encoding/drift vivo) e ficam
//   congelados como conhecidos.
// - Tabelas com policies mas sem CREATE na linhagem (drift de
//   painel, mesma família das ondas 14/15 da comunidade) não têm
//   estado de RLS auditável pela linhagem: ficam congeladas no
//   inventário de drift pra integração conferir no ambiente alvo.

const MIGRATIONS_ROOT = "supabase/migrations";
const DEDUPE_FILES = [
  "20260818221457_dedupe_exact_rls_policies_batch1.sql",
  "20260818221645_dedupe_rls_policy_encoding_artifacts.sql",
];

const migrationFiles = readdirSync(MIGRATIONS_ROOT)
  .filter((name) => name.endsWith(".sql"))
  .sort();
const readMigration = (name: string) =>
  readFileSync(join(MIGRATIONS_ROOT, name), "utf8");

type TableState = { rls: boolean | null; force: boolean };
type Policy = {
  table: string;
  name: string;
  cmd: string;
  permissive: string;
  roles: string[];
  using: string | null;
  check: string | null;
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

function normExpr(raw: string | null): string | null {
  if (raw === null) return null;
  let e = raw.trim().toLowerCase().replace(/\s+/g, " ");
  for (;;) {
    if (e.startsWith("(") && e.endsWith(")")) {
      const inner = balancedParens(e, 0);
      if (inner.end === e.length - 1) {
        e = inner.body.trim();
        continue;
      }
    }
    break;
  }
  return e;
}

function tableKey(raw: string): string {
  const clean = raw.trim().replace(/;$/, "").replace(/"/g, "");
  const parts = clean.split(".").map((p) => p.trim().toLowerCase());
  return parts.length === 1 ? `public.${parts[0]}` : parts.slice(-2).join(".");
}

function sweepMigrations(): {
  tables: Map<string, TableState>;
  policies: Map<string, Policy>;
  dedupeApplied: string[];
  dedupeUnmatched: string[];
  dynamicDropped: string[];
  dynamicUnparsed: string[];
} {
  const tables = new Map<string, TableState>();
  const policies = new Map<string, Policy>();
  const dynamicDropped: string[] = [];
  const dynamicUnparsed: string[] = [];
  const tableOf = (k: string): TableState => {
    const t = tables.get(k) ?? { rls: null, force: false };
    tables.set(k, t);
    return t;
  };

  for (const file of migrationFiles) {
    const sql = stripComments(readMigration(file));
    type Event = { at: number; run: () => void };
    const events: Event[] = [];

    for (const m of sql.matchAll(
      /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([a-zA-Z0-9_."]+)/gi,
    )) {
      const k = tableKey(m[1]);
      events.push({ at: m.index ?? 0, run: () => tableOf(k) });
    }
    for (const m of sql.matchAll(
      /DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?([a-zA-Z0-9_."]+)/gi,
    )) {
      const k = tableKey(m[1]);
      events.push({
        at: m.index ?? 0,
        run: () => {
          tables.delete(k);
          for (const [pk, p] of policies) {
            if (p.table === k) policies.delete(pk);
          }
        },
      });
    }
    for (const m of sql.matchAll(
      /ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?([a-zA-Z0-9_."]+)\s+(ENABLE|DISABLE|FORCE|NO\s+FORCE)\s+ROW\s+LEVEL\s+SECURITY/gi,
    )) {
      const k = tableKey(m[1]);
      const op = (m[2] ?? "").toUpperCase().replace(/\s+/g, " ");
      events.push({
        at: m.index ?? 0,
        run: () => {
          const t = tableOf(k);
          if (op === "ENABLE") t.rls = true;
          if (op === "DISABLE") t.rls = false;
          if (op === "FORCE") t.force = true;
          if (op === "NO FORCE") t.force = false;
        },
      });
    }
    for (const m of sql.matchAll(
      /CREATE\s+POLICY\s+("[^"]+"|[a-zA-Z0-9_]+)\s+ON\s+([a-zA-Z0-9_."]+)/gi,
    )) {
      const at = m.index ?? 0;
      const name = (m[1] ?? "").replace(/"/g, "");
      const k = tableKey(m[2]);
      const tailFull = sql.slice(m.index + m[0].length, m.index + m[0].length + 4000);
      const semi = tailFull.indexOf(";");
      const stmt = semi === -1 ? tailFull : tailFull.slice(0, semi);
      events.push({
        at,
        run: () => {
          const pol: Policy = {
            table: k,
            name,
            cmd: "ALL",
            permissive: "PERMISSIVE",
            roles: ["public"],
            using: null,
            check: null,
          };
          const asM = stmt.match(/\bAS\s+(PERMISSIVE|RESTRICTIVE)\b/i);
          if (asM) pol.permissive = (asM[1] ?? "").toUpperCase();
          const forM = stmt.match(/\bFOR\s+(ALL|SELECT|INSERT|UPDATE|DELETE)\b/i);
          if (forM) pol.cmd = (forM[1] ?? "").toUpperCase();
          const toM = stmt.match(/\bTO\s+([a-zA-Z0-9_",\s]+?)(?=\bUSING\b|\bWITH\b|$)/i);
          if (toM) {
            pol.roles = (toM[1] ?? "")
              .split(",")
              .map((r) => r.trim().replace(/"/g, "").toLowerCase())
              .filter((r) => r.length > 0);
          }
          const usingM = stmt.match(/\bUSING\s*\(/i);
          if (usingM && usingM.index !== undefined) {
            const open = stmt.indexOf("(", usingM.index);
            pol.using = normExpr(balancedParens(stmt, open).body);
          }
          const checkM = stmt.match(/\bWITH\s+CHECK\s*\(/i);
          if (checkM && checkM.index !== undefined) {
            const open = stmt.indexOf("(", checkM.index);
            pol.check = normExpr(balancedParens(stmt, open).body);
          }
          policies.set(`${k}|${name}`, pol);
        },
      });
    }
    for (const m of sql.matchAll(
      /DROP\s+POLICY\s+(?:IF\s+EXISTS\s+)?("[^"]+"|[a-zA-Z0-9_]+)\s+ON\s+([a-zA-Z0-9_."]+)/gi,
    )) {
      const name = (m[1] ?? "").replace(/"/g, "");
      const k = tableKey(m[2]);
      events.push({
        at: m.index ?? 0,
        run: () => policies.delete(`${k}|${name}`),
      });
    }
    // Loops dinâmicos DROP POLICY via pg_policies: o EXECUTE
    // format('DROP POLICY %I ON ...') apaga TODAS as policies das
    // tabelas da consulta em pg_policies imediatamente anterior
    // (tablename literal, IN (...) ou variável de FOREACH ARRAY).
    // As migrations de dedupe ficam fora: lá o drop é por tupla
    // (tabela, drop, keep), aplicado abaixo.
    if (!DEDUPE_FILES.includes(file)) {
      for (const m of sql.matchAll(
        /EXECUTE\s+format\(\s*'DROP POLICY[^']*'/gi,
      )) {
        const at = m.index ?? 0;
        const window = sql.slice(Math.max(0, at - 1500), at);
        const q = window.toLowerCase().lastIndexOf("pg_policies");
        if (q === -1) continue;
        const seg = window.slice(q);
        const schema =
          seg.match(/schemaname\s*=\s*'([a-z_]+)'/i)?.[1] ?? "public";
        let targets: string[] | null = null;
        const inM = seg.match(/tablename\s+IN\s*\(([^)]*)\)/i);
        const eqM = seg.match(/tablename\s*=\s*'([a-z0-9_]+)'/i);
        const varM = seg.match(/tablename\s*=\s*([a-z_][a-z0-9_]*)\b/i);
        if (inM) {
          targets = [...(inM[1] ?? "").matchAll(/'([a-z0-9_]+)'/g)].map(
            (x) => x[1] ?? "",
          );
        } else if (eqM) {
          targets = [eqM[1] ?? ""];
        } else if (varM) {
          const arrays = [
            ...window.matchAll(
              new RegExp(
                `FOREACH\\s+${varM[1]}\\s+IN\\s+ARRAY\\s+ARRAY\\s*\\[([\\s\\S]*?)\\]`,
                "gi",
              ),
            ),
          ];
          const last = arrays[arrays.length - 1];
          if (last) {
            targets = [...(last[1] ?? "").matchAll(/'([a-z0-9_]+)'/g)].map(
              (x) => x[1] ?? "",
            );
          }
        }
        if (!targets || targets.length === 0) {
          dynamicUnparsed.push(file);
          continue;
        }
        const keys = targets.map((t) => `${schema}.${t}`);
        events.push({
          at,
          run: () => {
            for (const [pk, pol] of policies) {
              if (keys.includes(pol.table)) {
                dynamicDropped.push(`${file}|${pol.table}|${pol.name}`);
                policies.delete(pk);
              }
            }
          },
        });
      }
    }
    for (const event of events.sort((a, b) => a.at - b.at)) event.run();
  }

  // Drops dinâmicos das migrations de dedupe (tuplas tabela/drop/keep).
  const dedupeApplied: string[] = [];
  const dedupeUnmatched: string[] = [];
  const seenPairs = new Set<string>();
  for (const file of DEDUPE_FILES) {
    const sql = stripComments(readMigration(file));
    for (const m of sql.matchAll(
      /\(\s*'([a-z0-9_]+)'\s*,\s*'([^']+)'\s*,\s*'([^']+)'\s*\)/g,
    )) {
      const t = m[1] ?? "";
      const drop = m[2] ?? "";
      const keep = m[3] ?? "";
      const pairKey = `${t}|${drop}`;
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);
      const pk = `public.${t}|${drop}`;
      if (policies.has(pk)) {
        policies.delete(pk);
        dedupeApplied.push(`${t}|${drop}|${keep}`);
      } else {
        dedupeUnmatched.push(`${t}|${keep}`);
      }
    }
  }

  return { tables, policies, dedupeApplied, dedupeUnmatched, dynamicDropped, dynamicUnparsed };
}

const BROWSER_ROLES = ["public", "anon", "authenticated"];
const browserRoles = (p: Policy) =>
  p.roles.some((r) => BROWSER_ROLES.includes(r));
// Semântica do Postgres: USING omitido = true; WITH CHECK omitido
// herda o USING efetivo.
const effUsing = (p: Policy): string => p.using ?? "true";
const effCheck = (p: Policy): string => p.check ?? effUsing(p);

function writeOffenders(policies: Map<string, Policy>): string[] {
  const out: string[] = [];
  for (const p of policies.values()) {
    if (p.permissive !== "PERMISSIVE" || !browserRoles(p)) continue;
    if (p.cmd === "INSERT" && effCheck(p) === "true") out.push(`${p.table}|${p.name}`);
    if (p.cmd === "UPDATE" && (effUsing(p) === "true" || effCheck(p) === "true"))
      out.push(`${p.table}|${p.name}`);
    if (p.cmd === "DELETE" && effUsing(p) === "true") out.push(`${p.table}|${p.name}`);
    if (p.cmd === "ALL" && (effUsing(p) === "true" || effCheck(p) === "true"))
      out.push(`${p.table}|${p.name}`);
  }
  return out.sort();
}

function selectTruePolicies(policies: Map<string, Policy>): string[] {
  const out: string[] = [];
  for (const p of policies.values()) {
    if (p.permissive !== "PERMISSIVE" || !browserRoles(p)) continue;
    if ((p.cmd === "SELECT" || p.cmd === "ALL") && effUsing(p) === "true")
      out.push(`${p.table}|${p.name}`);
  }
  return out.sort();
}

function publicTablesWithoutRls(tables: Map<string, TableState>): string[] {
  const out: string[] = [];
  for (const [k, v] of tables) {
    if (k.startsWith("public.") && v.rls !== true) out.push(k);
  }
  return out.sort();
}

// Inventários classificados completos (onda 30). Tabela/policy nova
// nas classes auditadas quebra a suíte até ser classificada aqui.

const PUBLIC_TABLES = [
  "public.account_deletion_requests",
  "public.ad_campaign_admin_actions",
  "public.ad_campaigns",
  "public.ad_targets",
  "public.addresses",
  "public.admin_mfa_enforcement",
  "public.admin_users",
  "public.ai_image_generations",
  "public.ai_moderation_log",
  "public.ai_rate_limits",
  "public.ai_usage_log",
  "public.analytics_daily_metrics",
  "public.analytics_events",
  "public.analytics_sessions",
  "public.api_cache",
  "public.application_logs",
  "public.banned_users",
  "public.billing_audit_log",
  "public.billing_plans",
  "public.billing_transactions",
  "public.business_claims",
  "public.business_data",
  "public.business_direct_message_reports",
  "public.business_direct_messages",
  "public.business_direct_thread_participants",
  "public.business_direct_threads",
  "public.business_gallery",
  "public.business_hours",
  "public.business_hours_exceptions",
  "public.business_operation_config",
  "public.business_premium_links",
  "public.business_products",
  "public.business_profile_corrections",
  "public.business_profile_fact_provenance",
  "public.business_profile_reports",
  "public.business_services",
  "public.business_stats",
  "public.business_subscriptions",
  "public.catalog_eligibility_rule",
  "public.catalog_entitlement_policy",
  "public.catalog_item",
  "public.catalog_pricing_policy",
  "public.categories",
  "public.classified_comments",
  "public.classified_favorites",
  "public.classified_likes",
  "public.classified_reports",
  "public.classifieds",
  "public.comment_likes",
  "public.comments",
  "public.commercial_catalog_version",
  "public.communication_channel_audit",
  "public.communication_channel_requests",
  "public.communication_channel_territories",
  "public.communication_channels",
  "public.communication_publication_distribution",
  "public.communication_publications",
  "public.community_direct_message_reports",
  "public.community_direct_messages",
  "public.community_direct_thread_participants",
  "public.community_direct_threads",
  "public.community_entity_links",
  "public.community_interest_registrations",
  "public.community_issue_reports",
  "public.community_issue_supports",
  "public.community_issues",
  "public.community_memberships",
  "public.community_poll_options",
  "public.community_poll_votes",
  "public.community_polls",
  "public.community_posts",
  "public.community_questions",
  "public.community_reports",
  "public.community_social_audit_log",
  "public.community_user_moderation_actions",
  "public.conversations",
  "public.delivery_area_polygons",
  "public.delivery_areas",
  "public.delivery_neighborhoods",
  "public.delivery_occurrences",
  "public.dpo_requests",
  "public.driver_data",
  "public.driver_locations",
  "public.driver_moderation_events",
  "public.driver_routes",
  "public.education_analytics_events",
  "public.education_events",
  "public.education_lead_events",
  "public.education_leads",
  "public.education_profiles",
  "public.education_programs",
  "public.email_logs",
  "public.emergency_alerts",
  "public.emergency_contacts",
  "public.emergency_delivery_log",
  "public.event_participants",
  "public.event_reminders",
  "public.event_review_helpfulness",
  "public.event_reviews",
  "public.event_saved_items",
  "public.events",
  "public.function_audit",
  "public.gastronomy_niche_upgrade_history",
  "public.gastronomy_profiles",
  "public.group_members_new",
  "public.group_message_reactions",
  "public.group_message_reports",
  "public.group_messages_new",
  "public.groups",
  "public.location_aliases",
  "public.location_boundaries",
  "public.locations",
  "public.lost_found_comments",
  "public.lost_found_posts",
  "public.media_asset_links",
  "public.media_assets",
  "public.menu_categories",
  "public.menu_item_addons",
  "public.menu_item_availability",
  "public.menu_item_variants",
  "public.menu_items",
  "public.menu_promotion_items",
  "public.menu_promotions",
  "public.menus",
  "public.messages",
  "public.mobility_price_quotes",
  "public.notification_preferences",
  "public.notifications",
  "public.order_items",
  "public.order_timeline_events",
  "public.orders",
  "public.pickup_points",
  "public.pii_access_log",
  "public.pizza_doughs",
  "public.pizza_edges",
  "public.pizza_flavors",
  "public.pizza_menu_items",
  "public.pizza_niche_configs",
  "public.pizza_sizes",
  "public.post_likes_new",
  "public.post_share_events",
  "public.posts",
  "public.pricing_additional_fees",
  "public.pricing_audit_log",
  "public.pricing_peak_hour_multipliers",
  "public.pricing_rules",
  "public.privacy_subject_request_events",
  "public.privacy_subject_requests",
  "public.professional_data",
  "public.professional_favorites",
  "public.professional_jobs",
  "public.professional_lead_events",
  "public.professional_lead_messages",
  "public.professional_lead_quotes",
  "public.professional_leads",
  "public.professional_profile_media",
  "public.professional_service_engagements",
  "public.professional_stats",
  "public.profile_members",
  "public.profile_slug_history",
  "public.profile_username_history",
  "public.profiles",
  "public.public_business_search",
  "public.push_subscriptions",
  "public.qr_code_scans",
  "public.qr_codes",
  "public.question_answer_likes",
  "public.question_answers",
  "public.residential_localities",
  "public.review_helpfulness",
  "public.review_reports",
  "public.reviews",
  "public.ride_chat_messages",
  "public.ride_chats",
  "public.ride_offers",
  "public.ride_ratings",
  "public.ride_reports",
  "public.ride_requests",
  "public.ride_shares",
  "public.role_history",
  "public.route_reservations",
  "public.route_trips",
  "public.safety_audit_log",
  "public.safety_evidence",
  "public.safety_incidents",
  "public.saved_posts_new",
  "public.service_areas",
  "public.session_anomalies",
  "public.site_settings",
  "public.stripe_webhook_events",
  "public.subscription_plans",
  "public.territorial_group_members",
  "public.territorial_groups",
  "public.territory_communities",
  "public.territory_resolution_queue",
  "public.tourist_point_media",
  "public.tourist_point_saved_items",
  "public.tourist_points",
  "public.trust_admin_actions",
  "public.trust_events",
  "public.tryon_generations",
  "public.user_active_profiles",
  "public.user_consents",
  "public.user_deletion_schedule",
  "public.user_favorite_businesses",
  "public.user_follows",
  "public.user_mfa_status",
  "public.user_recommended_businesses",
  "public.user_residences",
  "public.user_roles",
  "public.user_sessions",
  "public.user_subscriptions",
  "public.vaga_applications",
  "public.vaga_reports",
  "public.vaga_saved_items",
  "public.vagas",
  "public.verification",
  "public.work_opportunities",
];

const NO_POLICY_TABLES = [
  "public.account_deletion_requests",
  "public.analytics_sessions",
  "public.banned_users",
  "public.catalog_eligibility_rule",
  "public.community_social_audit_log",
  "public.community_user_moderation_actions",
  "public.emergency_delivery_log",
  "public.group_message_reactions",
  "public.mobility_price_quotes",
  "public.profile_members",
  "public.review_helpfulness",
  "public.stripe_webhook_events",
  "public.trust_admin_actions",
  "public.trust_events",
  "public.user_active_profiles",
];

const SELECT_TRUE_POLICIES = [
  "public.business_gallery|Business gallery viewable",
  "public.business_hours_exceptions|Public can view hours exceptions",
  "public.business_hours|Public can view business hours",
  "public.business_operation_config|Public can view operation config",
  "public.business_premium_links|Links premium são públicos",
  "public.community_poll_options|Poll options viewable",
  "public.community_polls|Polls viewable",
  "public.community_posts|Community posts viewable",
  "public.location_boundaries|Public can read location boundaries",
  "public.lost_found_posts|lost_found_posts_public_read",
  "public.menu_item_availability|Availability viewable",
  "public.service_areas|public_read_service_areas",
  "public.territory_ai_content|territory_ai_content_public_read",
  "public.territory_communities|territory_communities_public_select",
];

const PRIVATE_NO_RLS_TABLES = [
  "private.analytics_ingest_rate_limits",
  "private.business_favorites_audit_log",
  "private.business_operation_receipts",
  "private.community_edge_rate_limits",
  "private.community_issue_support_rate_limits",
  "private.education_public_import_batches",
  "private.education_public_import_rows",
  "private.emergency_delivery_provider_events",
  "private.emergency_delivery_provider_payloads",
  "private.entity_contact_audit_log",
  "private.entity_contact_channels",
  "private.media_asset_migration_audit",
  "private.messaging_trust_audit_log",
  "private.notification_preferences_audit_log",
  "private.professional_credentials",
  "private.professional_credentials_audit_log",
  "private.profile_institution_management_scopes",
  "private.profile_verification_audit_log",
  "private.question_answer_like_rate_limits",
  "private.review_command_rate_limits",
  "private.sensitive_report_audit_log",
  "private.trust_command_rate_limits",
];

const DRIFT_POLICY_TABLES = [
  "public.alert_blocked_terms",
  "public.banners",
  "public.community_alert_reports",
  "public.community_alerts",
  "public.coupons",
  "public.driver_availability",
  "public.driver_profiles",
  "public.issue_blocked_terms",
  "public.profile_links",
  "public.ride_dispatch_audit",
  "public.territorial_highlights",
  "public.territory_ai_content",
  "storage.objects",
];

const DEDUPE_APPLIED = [
  "locations|Admins podem gerenciar locations|Admins can manage locations",
  "locations|Admins veem todas as locations|Admins can view all locations",
  "profiles|Admins podem suspender perfis|Admins can update profiles",
  "profiles|Admins veem todos os perfis|Admins can view all profiles",
  "profiles|Usuários veem seus próprios perfis completos|Users can view own profiles",
];

const DEDUPE_UNMATCHED = [
  "business_premium_links|Links premium são públicos",
  "business_products|Active products viewable",
  "business_services|Active services viewable",
  "business_subscriptions|Empresas podem ver suas próprias assinaturas",
  "driver_locations|Driver locations viewable",
];

describe("onda 30 — RLS e policies da linhagem", () => {
  const {
    tables,
    policies,
    dedupeApplied,
    dedupeUnmatched,
    dynamicDropped,
    dynamicUnparsed,
  } = sweepMigrations();

  it("inventário de tabelas public vigentes é exatamente o classificado", () => {
    const pub = [...tables.keys()].filter((k) => k.startsWith("public.")).sort();
    expect(pub).toEqual([...PUBLIC_TABLES].sort());
    expect(policies.size).toBe(471);
  });

  it("toda tabela public vigente tem RLS habilitado (classe RLS not enabled vazia)", () => {
    expect(publicTablesWithoutRls(tables)).toEqual([]);
  });

  it("tabelas com RLS e zero policies são exatamente as 15 fail-closed classificadas", () => {
    const withPolicy = new Set([...policies.values()].map((p) => p.table));
    const zero = [...tables.keys()]
      .filter((k) => k.startsWith("public.") && !withPolicy.has(k))
      .sort();
    expect(zero).toEqual([...NO_POLICY_TABLES].sort());
  });

  it("nenhuma policy de escrita sempre-verdadeira pra papéis de navegador (nem por omissão)", () => {
    expect(writeOffenders(policies)).toEqual([]);
  });

  it("policies de leitura sempre-verdadeiras são exatamente as 14 de conteúdo público", () => {
    expect(selectTruePolicies(policies)).toEqual(
      [...SELECT_TRUE_POLICIES].sort(),
    );
  });

  it("schema private não é exposto à API e suas tabelas sem RLS são as 22 classificadas", () => {
    const config = readFileSync("supabase/config.toml", "utf8");
    const schemasLine = config.match(/schemas\s*=\s*\[([^\]]*)\]/);
    expect(schemasLine?.[1] ?? "").not.toContain('"private"');
    const priv = [...tables.entries()]
      .filter(([k, v]) => k.startsWith("private.") && v.rls !== true)
      .map(([k]) => k)
      .sort();
    expect(priv).toEqual([...PRIVATE_NO_RLS_TABLES].sort());
  });

  it("tabelas com policies e sem CREATE na linhagem (drift) são exatamente as 13 conhecidas", () => {
    const drift = [...new Set([...policies.values()].map((p) => p.table))]
      .filter((t) => !tables.has(t))
      .sort();
    expect(drift).toEqual([...DRIFT_POLICY_TABLES].sort());
  });

  it("loops dinâmicos pg_policies aplicados: 46 drops, nenhum padrão novo sem modelo", () => {
    expect(dynamicUnparsed).toEqual([]);
    expect(dynamicDropped.length).toBe(46);
    // Fantasmas que o inventário anterior congelava como vigentes:
    for (const ghost of [
      "public.comments|Comments viewable",
      "public.community_issues|Issues viewable",
      "public.group_members_new|Group members viewable",
      "public.lost_found_posts|Lost found posts viewable",
      "public.post_likes_new|Likes viewable",
      "public.trust_events|Participants can read related trust events",
      "public.trust_admin_actions|Admins can manage trust admin actions",
    ]) {
      expect(policies.has(ghost), ghost).toBe(false);
    }
  });

  it("drops dinâmicos de dedupe: 5 aplicados e 5 não-casados congelados", () => {
    expect(dedupeApplied.sort()).toEqual([...DEDUPE_APPLIED].sort());
    expect(dedupeUnmatched.sort()).toEqual([...DEDUPE_UNMATCHED].sort());
  });

  it("a varredura morde: mutações sintéticas são detectadas", () => {
    const fakePolicies = new Map(policies);
    fakePolicies.set("public.profiles|fake_always_true_update", {
      table: "public.profiles",
      name: "fake_always_true_update",
      cmd: "UPDATE",
      permissive: "PERMISSIVE",
      roles: ["authenticated"],
      using: "true",
      check: null,
    });
    expect(writeOffenders(fakePolicies)).toEqual([
      "public.profiles|fake_always_true_update",
    ]);
    const fakeTables = new Map(tables);
    fakeTables.set("public.fake_sem_rls", { rls: null, force: false });
    expect(publicTablesWithoutRls(fakeTables)).toEqual([
      "public.fake_sem_rls",
    ]);
  });
});
