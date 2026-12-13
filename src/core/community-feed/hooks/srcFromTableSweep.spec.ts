import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

// Onda 15 — varredura de .from(...) de src/ x tabelas/colunas da linhagem.
// As ondas 12/13 travaram as RPCs e a onda 14 as chamadas .from das Edge
// Functions; esta fecha a varredura no código do app (src/): toda tabela
// chamada via PostgREST precisa de definição na linhagem (CREATE TABLE /
// ALTER / VIEW) ou nos tipos gerados, e toda coluna usada (select —
// incluindo embeds resolvidos pra relação alvo —, filtros, or, insert/
// update/upsert literais) precisa existir na definição.
//
// O extrator é ciente de receptor/variável: cadeias diretas atribuem pela
// última .from, builders guardados em variável atribuem pela tabela da
// atribuição (const query = db.from(t) ... query = query.eq(...)), e
// constantes de tabela são resolvidas por arquivo (const TABLE local,
// campos de classe this.tabela, mapas NAME.chave e constantes cujo valor
// é uma tabela/view conhecida). Métodos sem dono atribuível (builders
// recebidos por parâmetro) ficam fora — limitação declarada, igual à das
// ondas 12–14, que também não extraíam payloads em variável.
//
// Classes travadas:
// - DRIFT: tabela nos tipos gerados sem CREATE na linhagem (existe no
//   banco real); colunas conferidas contra os tipos.
// - VIEW DRIFT: idem para views dos tipos gerados.
// - NÃO PROVADA: tabela sem linhagem e sem tipos — dívida declarada com o
//   conjunto exato de colunas usadas travado (serviços escritos contra
//   tabelas que nunca foram criadas; criar/reconciliar é decisão à parte,
//   como o increment_metric da onda 12).
// - DEFEITOS CONHECIDOS/EXCEÇÕES: problemas de coluna travados um a um,
//   com motivo — qualquer problema novo (ou sumiço de um travado) quebra.

const ROOT = process.cwd();
const SRC_DIR = join(ROOT, "src");
const MIG_DIR = join(ROOT, "supabase/migrations");

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path, out);
    else out.push(path);
  }
  return out;
}

const prodFiles = walk(SRC_DIR).filter(
  (f) =>
    /\.tsx?$/.test(f) &&
    !f.includes("__tests__") &&
    !/\.spec\.tsx?$/.test(f) &&
    !/\.test\.tsx?$/.test(f) &&
    !f.endsWith("types.generated.ts"),
);

// ---------- definições: linhagem ----------
const lineageTables = new Map<string, Set<string>>();
const lineageViews = new Set<string>();
const ID_RE = String.raw`(?:(?:"public"|public)\.)?"?([a-z0-9_]+)"?`;
for (const file of readdirSync(MIG_DIR).filter((x) => x.endsWith(".sql")).sort()) {
  const sql = read(join(MIG_DIR, file));
  for (const m of sql.matchAll(
    new RegExp(String.raw`CREATE TABLE(?:\s+IF NOT EXISTS)?\s+` + ID_RE + String.raw`\s*\(([\s\S]*?)\n\)`, "g"),
  )) {
    if (!lineageTables.has(m[1])) lineageTables.set(m[1], new Set());
    for (const cm of m[2].matchAll(/^\s{2,}["']?([a-z0-9_]+)["']?\s+[A-Za-z]/gm)) {
      if (!["constraint", "primary", "foreign", "unique", "check", "exclude"].includes(cm[1])) {
        lineageTables.get(m[1])!.add(cm[1]);
      }
    }
  }
  for (const m of sql.matchAll(
    new RegExp(String.raw`ALTER TABLE(?:\s+IF EXISTS)?\s+(?:ONLY\s+)?` + ID_RE + String.raw`([\s\S]*?);`, "g"),
  )) {
    if (!lineageTables.has(m[1])) continue;
    for (const am of m[2].matchAll(/ADD COLUMN(?:\s+IF NOT EXISTS)?\s+"?([a-z0-9_]+)"?/g)) {
      lineageTables.get(m[1])!.add(am[1]);
    }
  }
  for (const m of sql.matchAll(new RegExp(String.raw`CREATE(?:\s+OR REPLACE)?\s+VIEW\s+` + ID_RE, "g"))) {
    lineageViews.add(m[1]);
  }
}

// ---------- definições: tipos gerados (Tables + Views) ----------
const genSrc = read(join(SRC_DIR, "integrations/supabase/types.generated.ts"));
function balancedText(src: string, start: number, open: string, close: string): number {
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    if (src[i] === open) depth++;
    else if (src[i] === close) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return src.length - 1;
}
function parseTypesBlock(blockName: string): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  const start = genSrc.indexOf(`    ${blockName}: {`);
  if (start < 0) return out;
  const open = genSrc.indexOf("{", start);
  const block = genSrc.slice(open, balancedText(genSrc, open, "{", "}") + 1);
  for (const m of block.matchAll(/\n      ([a-z0-9_]+): \{\n        Row: \{([\s\S]*?)\n        \}/g)) {
    out.set(m[1], new Set([...m[2].matchAll(/\n          ([a-z0-9_]+)\??:/g)].map((x) => x[1])));
  }
  return out;
}
const genTables = parseTypesBlock("Tables");
const genViews = parseTypesBlock("Views");
const allKnown = new Set([
  ...lineageTables.keys(),
  ...genTables.keys(),
  ...genViews.keys(),
  ...lineageViews,
]);

// ---------- constantes de tabela (mapas globais) ----------
const objectMaps = new Map<string, string>();
const bareConsts = new Map<string, string | null>();
for (const file of prodFiles) {
  const src = read(file);
  for (const m of src.matchAll(
    /const\s+([A-Za-z_$][\w$]*)\s*(?::\s*[^=;]+?)?=\s*\{([\s\S]*?)\}\s*(?:as\s+const\s*)?;/g,
  )) {
    if (!m[1].includes("TABLE")) continue;
    for (const e of m[2].matchAll(/(\w+)\s*:\s*['"`]([a-z0-9_]+)['"`]/g)) {
      objectMaps.set(`${m[1]}.${e[1]}`, e[2]);
    }
  }
  for (const m of src.matchAll(
    /const\s+([A-Za-z_$][\w$]*)\s*(?::\s*[^=;]+?)?=\s*['"`]([a-z0-9_]+)['"`]/g,
  )) {
    if (!m[1].includes("TABLE")) continue;
    if (bareConsts.has(m[1]) && bareConsts.get(m[1]) !== m[2]) bareConsts.set(m[1], null);
    else bareConsts.set(m[1], m[2]);
  }
}

// ---------- extração ----------
const used = new Map<string, Map<string, Set<string>>>();
const relations = new Map<string, Set<string>>();
const dynamicFromSites: string[] = [];
const buckets = new Map<string, Set<string>>();

function addCol(table: string, col: string, site: string): void {
  if (!used.has(table)) used.set(table, new Map());
  const cols = used.get(table)!;
  if (!cols.has(col)) cols.set(col, new Set());
  cols.get(col)!.add(site);
}

function splitDepth0(s: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let cur = "";
  for (const c of s) {
    if (c === "(" || c === "[" || c === "{") depth++;
    if (c === ")" || c === "]" || c === "}") depth--;
    if (c === "," && depth === 0) {
      parts.push(cur);
      cur = "";
    } else cur += c;
  }
  if (cur.trim()) parts.push(cur);
  return parts;
}

function parseSelect(arg: string, owner: string, site: string): void {
  for (const rawPart of splitDepth0(arg)) {
    const p = rawPart.trim();
    if (!p || p === "*") continue;
    const em = /^(?:([a-z0-9_]+)\s*:\s*)?([a-z0-9_]+)(?:![\w-]+)?\s*\(([\s\S]*)\)$/.exec(p);
    if (em) {
      const target = em[2];
      if (!relations.has(target)) relations.set(target, new Set());
      relations.get(target)!.add(site);
      parseSelect(em[3], target, site);
      continue;
    }
    const bare = p.replace(/^(?:[a-z0-9_]+\s*:\s*)?/, "").replace(/![\w-]+$/, "").trim();
    if (allKnown.has(bare) && bare !== owner) {
      if (!relations.has(bare)) relations.set(bare, new Set());
      relations.get(bare)!.add(site);
      continue;
    }
    const col = p.split(/->|::|\s/)[0];
    if (/^[a-z0-9_]+$/.test(col) && col !== "count") addCol(owner, col, site);
  }
}

function objectKeys(text: string): string[] {
  const keys: string[] = [];
  let depth = 0;
  let cur = "";
  const tokens: string[] = [];
  for (const c of text) {
    if (c === "{" || c === "[" || c === "(") depth++;
    if (c === "}" || c === "]" || c === ")") depth--;
    cur += c;
    if (depth === 1 && (c === "," || c === "}")) {
      tokens.push(cur);
      cur = "";
    }
  }
  for (const t of tokens) {
    const km = /^\s*\{?\s*(?:\.\.\.[^,]+|([A-Za-z_$][\w$]*|'[^']+'|"[^"]+")\s*[:=,}]?\s*)/.exec(t);
    if (km && km[1]) keys.push(km[1].replace(/['"]/g, ""));
  }
  return keys;
}

const EVENT_RE =
  /\.from\s*|\.(select|eq|neq|gt|gte|lt|lte|in|not|is|order|insert|update|upsert|or|ilike|filter|contains|containedBy|overlaps|textSearch|match)\s*\(/g;
const NOISE_RECEIVERS = new Set([
  "Array", "Buffer", "Uint8Array", "Int8Array", "Uint16Array", "Int16Array",
  "Uint32Array", "Int32Array", "Float32Array", "Float64Array", "Set", "Map",
  "WeakMap", "Object", "Promise", "Date", "JSON", "Number", "String", "BigInt",
]);
const FILTER_METHODS = new Set([
  "eq", "neq", "gt", "gte", "lt", "lte", "in", "not", "is", "order",
  "ilike", "filter", "contains", "containedBy", "overlaps", "textSearch",
]);

for (const file of prodFiles) {
  const rel = relative(ROOT, file);
  const src = read(file);
  const fields = new Map<string, string>();
  for (const m of src.matchAll(
    /const\s+([A-Za-z_$][\w$]*)\s*(?::\s*[^=;]+?)?=\s*['"`]([a-z0-9_]+)['"`]/g,
  )) {
    if (m[1].includes("TABLE") || allKnown.has(m[2])) fields.set(m[1], m[2]);
  }
  for (const m of src.matchAll(
    /(?:private\s+|protected\s+|public\s+|readonly\s+|static\s+|declare\s+)*([A-Za-z_$][\w$]*)\s*(?::\s*[^=;]{0,60})?=\s*['"`]([a-z0-9_]+)['"`]/g,
  )) {
    if (m[1].toLowerCase().includes("table")) fields.set(m[1], m[2]);
  }
  const varTable = new Map<string, string>();
  let lastFrom: string | null = null;
  EVENT_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = EVENT_RE.exec(src)) !== null) {
    const pos = m.index;
    const line = src.slice(0, pos).split("\n").length;
    const site = `${rel}:${line}`;
    if (m[0].startsWith(".from")) {
      const receiverMatch = /([A-Za-z_$][\w$]*)\s*$/.exec(src.slice(Math.max(0, pos - 24), pos));
      if (receiverMatch && NOISE_RECEIVERS.has(receiverMatch[1])) continue;
      let i = EVENT_RE.lastIndex;
      while (/\s/.test(src[i])) i++;
      if (src[i] === "<") i = balancedText(src, i, "<", ">") + 1;
      while (/\s/.test(src[i])) i++;
      if (src[i] !== "(") continue;
      i++;
      while (/\s/.test(src[i])) i++;
      let table: string | null = null;
      let expr: string | null = null;
      const ch = src[i];
      if (ch === "'" || ch === '"' || ch === "`") {
        const end = src.indexOf(ch, i + 1);
        table = src.slice(i + 1, end);
        EVENT_RE.lastIndex = end + 1;
      } else {
        const em2 = /^[A-Za-z_$][\w$.]*/.exec(src.slice(i));
        expr = em2 ? em2[0] : "?";
        if (expr.startsWith("this.")) table = fields.get(expr.slice(5)) ?? null;
        else if (expr.includes(".")) table = objectMaps.get(expr) ?? null;
        else table = fields.get(expr) ?? bareConsts.get(expr) ?? null;
        EVENT_RE.lastIndex = i + (em2 ? em2[0].length : 0);
      }
      const before = src.slice(Math.max(0, pos - 80), pos);
      if (/storage\s*$/.test(before) || /\.storage\s*\.\s*$/.test(before)) {
        const name = table ?? expr ?? "?";
        if (!buckets.has(name)) buckets.set(name, new Set());
        buckets.get(name)!.add(site);
        lastFrom = null;
        continue;
      }
      if (!table) {
        dynamicFromSites.push(`${rel}::${expr ?? "?"}`);
        lastFrom = null;
        continue;
      }
      lastFrom = table;
      if (!used.has(table)) used.set(table, new Map());
      const back = src.slice(Math.max(0, pos - 240), pos);
      const am = /([A-Za-z_$][\w$]*)\s*=\s*(?:await\s+)?[A-Za-z_$][\w$.]*\s*$/.exec(back);
      if (am) varTable.set(am[1], table);
      continue;
    }
    const method = m[1];
    const beforeText = src.slice(Math.max(0, pos - 120), pos);
    const rm = /([A-Za-z_$][\w$]*)\s*$/.exec(beforeText);
    let owner: string | null = null;
    if (rm) {
      if (varTable.has(rm[1])) owner = varTable.get(rm[1])!;
      else continue;
    } else if (/[)\]]\s*$/.test(beforeText)) {
      owner = lastFrom;
    } else {
      continue;
    }
    if (!owner) continue;
    let i = EVENT_RE.lastIndex;
    while (/\s/.test(src[i])) i++;
    if (method === "select" || FILTER_METHODS.has(method)) {
      const ch = src[i];
      if (ch === "'" || ch === '"' || ch === "`") {
        const end = src.indexOf(ch, i + 1);
        const arg = src.slice(i + 1, end);
        if (method === "select") {
          parseSelect(arg, owner, site);
        } else if (method === "or") {
          for (const term of arg.split(",")) {
            const parts = term.trim().split(".");
            if (parts.length >= 3 && allKnown.has(parts[0]) && parts[0] !== owner) {
              addCol(parts[0], parts[1], site);
            } else if (parts.length >= 2) {
              addCol(owner, parts[0].split("->")[0], site);
            }
          }
        } else if (!arg.includes("${")) {
          const base = arg.split("->")[0];
          const dot = base.indexOf(".");
          if (dot > 0 && allKnown.has(base.slice(0, dot)) && base.slice(0, dot) !== owner) {
            addCol(base.slice(0, dot), base.slice(dot + 1), site);
          } else {
            addCol(owner, base, site);
          }
        }
        EVENT_RE.lastIndex = Math.max(EVENT_RE.lastIndex, end + 1);
      }
    } else {
      let j = i;
      if (src[j] === "[") {
        const bEnd = balancedText(src, j, "[", "]");
        const inner = src.slice(j, bEnd);
        const brace = inner.indexOf("{");
        if (brace >= 0) {
          const oEnd = balancedText(src, j + brace, "{", "}");
          for (const k of objectKeys(src.slice(j + brace, oEnd + 1))) addCol(owner, k, site);
        }
      } else if (src[j] === "{") {
        const oEnd = balancedText(src, j, "{", "}");
        for (const k of objectKeys(src.slice(j, oEnd + 1))) addCol(owner, k, site);
      }
    }
  }
}

// ---------- conjuntos declarados ----------

// Tabelas drift: existem nos tipos gerados (banco real) sem CREATE na
// linhagem. O conjunto é calculado e precisa ser exatamente este.
const DECLARED_DRIFT_TABLES = [
  "alert_blocked_terms",
  "banners",
  "city_metadata",
  "classified_categories",
  "classified_subcategories",
  "community_alert_reports",
  "community_alerts",
  "community_issue_reports",
  "community_questions",
  "coupons",
  "driver_availability",
  "location_versions",
  "module_rollouts",
  "neighborhood_boundaries",
  "postal_code_history",
  "professional_slug_history",
  "profile_links",
  "ride_dispatch_audit",
  "territorial_highlights",
  "territory_ai_content",
  "territory_change_events",
].sort();

// Views drift: idem, no bloco Views dos tipos gerados.
const DECLARED_DRIFT_VIEWS = ["driver_complete_profile", "public_profile_links"].sort();

// Tabelas sem linhagem e sem tipos: serviços escritos contra tabelas que
// nunca foram criadas. Dívida declarada — o conjunto de colunas usadas é
// travado exatamente; criar/reconciliar exige decisão de esquema à parte.
// alerts: serviço legado de alertas (core/alerts) sem consumidor vivo; o
// sistema canônico é community_alerts via mutate_community_alert (onda 13).
// metrics_history: alvo presumido do increment_metric (dívida da onda 12).
// promotions: contrato do app (AdminPromotionsService/AdminGastronomyService)
// tratado como tabela real pela lane de pagamentos — ambiente decide.
const UNPROVEN_TABLES: Record<string, string[]> = {
  alerts: ["city", "created_at", "id", "neighborhood", "status", "street"],
  community_post_flags: ["created_at", "description", "flagged_by", "id", "post_id", "reason"],
  community_ride_posts: [
    "author_profile_id", "content", "created_at", "destination", "flag_count",
    "id", "intent", "interested_count", "moderated_at", "moderation_reason",
    "moderation_status",
  ],
  family_connections: [
    "child_email", "child_id", "created_at", "id", "parent_id",
    "relationship_type", "responded_at", "status",
  ],
  family_geofences: ["created_at", "id", "user_id"],
  family_location_alerts: ["created_at", "id", "read", "user_id"],
  family_location_sharing_settings: ["user_id"],
  family_locations: ["updated_at", "user_id"],
  fraud_alerts: [
    "created_at", "description", "driver_profile_id", "evidence", "fraud_type",
    "id", "ride_id", "severity", "status",
  ],
  location_history: ["created_at", "profile_id"],
  metrics_history: ["created_at", "metric_name"],
  promotions: [
    "business_id", "code", "created_at", "expires_at", "id", "is_active",
    "starts_at", "type", "usage_count",
  ],
};

// Embeds por coluna FK (recurso = coluna *_id da tabela dona, não tabela):
// o alvo real é profiles nos três casos (colunas aninhadas conferidas
// contra profiles). Qualquer outro embed sem definição quebra a trava.
const FK_EMBED_TARGETS: Record<string, string> = {
  created_by: "profiles",
  member_profile_id: "profiles",
  sender_profile_id: "profiles",
};

// Problemas de coluna tolerados, um a um, com motivo. Qualquer problema
// fora desta lista — ou um item dela que suma — quebra a trava.
// - banners.view_count/click_count: contrato das RPCs increment_banner_*
//   criadas na onda 12 (a função grava as colunas; o snapshot de tipos da
//   tabela drift não as lista).
// - ride_requests.actual_fare: ambiguidade documentada G104 — as migrações
//   pendentes G73/G74 leem ride.actual_fare e o snapshot não o expõe; o doc
//   g104 proíbe assumir que existe ou que foi removido.
// - driver_data.status/current_lat/current_lng: DEFEITO CONHECIDO — o
//   DriverRepository (infraestrutura) modela um esquema imaginado de
//   motorista (status active/inactive/suspended, lat/lng soltos); o real é
//   is_online/is_available/current_location e as leituras canônicas vivem
//   nos serviços de mobilidade. Sem instanciação em produção além do
//   barrel/teste do próprio repositório; corrigir é redesenhar o modelo.
// - professional_jobs.professional_id/is_active: DEFEITO CONHECIDO —
//   getJobs/createJob tratam professional_jobs como listagem de serviços,
//   mas a tabela é de ordens de trabalho (profile_id, status job_status
//   pending/in_progress/completed/cancelled, sem category/duration_hours/
//   price_type). Não há mapeamento honesto; exige decisão de esquema.
// - profiles.passenger_*: DEFEITO CONHECIDO — a leitura de reputação de
//   passageiro em profile.admin-user-queries usa passenger_rating/
//   passenger_trust_level/passenger_completed_rides, que não existem em
//   profiles nem na linhagem; sem consumidor vivo encontrado.
const KNOWN_COLUMN_PROBLEMS = [
  "banners.click_count",
  "banners.view_count",
  "driver_data.current_lat",
  "driver_data.current_lng",
  "driver_data.status",
  "professional_jobs.is_active",
  "professional_jobs.professional_id",
  "profiles.passenger_completed_rides",
  "profiles.passenger_rating",
  "profiles.passenger_trust_level",
  "ride_requests.actual_fare",
].sort();

// Sites de .from dinâmico (tabela por parâmetro/config/helper genérico):
// inventário exato "arquivo::expressão" com multiplicidade.
const DECLARED_DYNAMIC_FROM: Record<string, number> = {
  "src/core/admin/services/OperationalDiagnosticsService.ts::definition.table": 1,
  "src/core/business/niches/pizzaria/PizzaAdminService.ts::table": 3,
  "src/core/engagement/services/ProfileSavedEntityService.ts::config.tableName": 5,
  "src/core/infrastructure/database/query-builders/QueryBuilder.ts::table": 10,
  "src/core/tracking/services/TrackingService.ts::tableName": 3,
  "src/integrations/supabase/services/supabaseHelpers.ts::tableName": 8,
};

// Buckets de storage chamados de src/ (expressão do argumento, pois todos
// os sites passam variável): inventário exato com multiplicidade de sites.
const DECLARED_BUCKETS: Record<string, number> = {
  "MEDIA_STORAGE_BUCKETS.VERIFICATION_DOCUMENTS": 1,
  bucket: 3,
  "options.bucket": 3,
};

function usedColumns(table: string): string[] {
  return [...(used.get(table)?.keys() ?? [])].sort();
}

describe("varredura de .from de src/ x tabelas/colunas (onda 15)", () => {
  it("tabelas drift chamadas (tipos sem linhagem) são exatamente as declaradas", () => {
    const driftTables = [...used.keys()]
      .filter((t) => genTables.has(t) && !lineageTables.has(t) && !lineageViews.has(t))
      .sort();
    expect(driftTables).toEqual(DECLARED_DRIFT_TABLES);
    const driftViews = [...used.keys()]
      .filter((t) => genViews.has(t) && !lineageTables.has(t) && !lineageViews.has(t))
      .sort();
    expect(driftViews).toEqual(DECLARED_DRIFT_VIEWS);
  });

  it("toda tabela chamada tem definição, é drift declarado ou dívida travada", () => {
    const missing: string[] = [];
    for (const table of used.keys()) {
      if (allKnown.has(table)) continue;
      if (table in UNPROVEN_TABLES) continue;
      if (table in FK_EMBED_TARGETS) continue;
      missing.push(table);
    }
    expect(missing.sort()).toEqual([]);
  });

  it("tabelas não provadas têm exatamente o conjunto de colunas usadas travado", () => {
    for (const [table, declared] of Object.entries(UNPROVEN_TABLES)) {
      expect(usedColumns(table), table).toEqual([...declared].sort());
    }
    const unprovenCalled = [...used.keys()]
      .filter((t) => !allKnown.has(t) && !(t in FK_EMBED_TARGETS))
      .sort();
    expect(unprovenCalled).toEqual(Object.keys(UNPROVEN_TABLES).sort());
  });

  it("colunas drift usadas (tipos sem linhagem) são exatamente as declaradas", () => {
    const computed: Record<string, string[]> = {};
    for (const [table, cols] of used) {
      if (!lineageTables.has(table) || !genTables.has(table)) continue;
      const drift = [...cols.keys()]
        .filter((c) => !lineageTables.get(table)!.has(c) && genTables.get(table)!.has(c))
        .sort();
      if (drift.length) computed[table] = drift;
    }
    expect(computed).toEqual({
      business_claims: ["mensagem", "user_id"],
      business_data: ["is_headquarters", "parent_business_id", "unit_name"],
      classifieds: ["category_id", "is_active", "is_featured", "public_id", "slug", "subcategory_id"],
      community_issues: [
        "author_profile_id", "city", "neighborhood_display", "priority",
        "report_count", "support_count", "under_review",
      ],
      education_analytics_events: ["business_data_id"],
      emergency_alerts: ["alert_type"],
      events: ["latitude", "longitude"],
      locations: ["boundary"],
      notifications: ["deleted_at", "priority", "read"],
      posts: ["reach"],
      professional_data: ["hourly_rate", "price_type"],
      ride_requests: [
        "cancelled_at", "completed_at", "departure_time", "driver_accepted_at",
        "driver_assigned_at", "pickup_location_id", "started_at",
      ],
    });
  });

  it("problemas de coluna são exatamente os defeitos/exceções declarados", () => {
    const problems: string[] = [];
    for (const [table, cols] of used) {
      if (table in UNPROVEN_TABLES) continue;
      if (table in FK_EMBED_TARGETS) {
        const target = FK_EMBED_TARGETS[table];
        const known = genTables.get(target) ?? lineageTables.get(target) ?? new Set<string>();
        for (const col of cols.keys()) {
          if (!known.has(col)) problems.push(`${table}.${col}`);
        }
        continue;
      }
      if (lineageViews.has(table) && !lineageTables.has(table)) continue;
      const lineage = lineageTables.get(table);
      const gen = genTables.get(table) ?? genViews.get(table);
      for (const col of cols.keys()) {
        if (lineage && (lineage.has(col) || gen?.has(col))) continue;
        if (!lineage && gen?.has(col)) continue;
        problems.push(`${table}.${col}`);
      }
    }
    expect(problems.sort()).toEqual(KNOWN_COLUMN_PROBLEMS);
  });

  it("embeds apontam para relações definidas ou FK declarada", () => {
    const unknown = [...relations.keys()]
      .filter((t) => !allKnown.has(t) && !(t in UNPROVEN_TABLES) && !(t in FK_EMBED_TARGETS))
      .sort();
    expect(unknown).toEqual([]);
    const fkUsed = [...relations.keys()].filter((t) => t in FK_EMBED_TARGETS).sort();
    expect(fkUsed).toEqual(Object.keys(FK_EMBED_TARGETS).sort());
  });

  it("sites de .from dinâmico e buckets são exatamente os inventariados", () => {
    const dynamicCounts: Record<string, number> = {};
    for (const site of dynamicFromSites) {
      dynamicCounts[site] = (dynamicCounts[site] ?? 0) + 1;
    }
    expect(dynamicCounts).toEqual(DECLARED_DYNAMIC_FROM);
    const bucketCounts: Record<string, number> = {};
    for (const [name, sites] of buckets) bucketCounts[name] = sites.size;
    expect(bucketCounts).toEqual(DECLARED_BUCKETS);
  });

  it("correções da onda 15 estão aplicadas", () => {
    const emailService = read("src/core/notifications/services/EmailService.ts");
    expect(emailService).not.toContain(".order('sent_at'");
    expect(emailService).toContain(".order('created_at'");
    const emailLogsPage = read("src/app/pages/EmailLogsPage.tsx");
    expect(emailLogsPage).not.toContain("log.sent_at");
    expect(emailLogsPage).not.toContain("log.recipient_email");
    expect(emailLogsPage).not.toContain("log.category");
    expect(emailLogsPage).toContain("log.created_at");
    expect(emailLogsPage).toContain("log.template");

    const adminService = read("src/core/admin/services/AdminService.ts");
    expect(adminService).not.toContain("profile_complete");
    expect(adminService).not.toContain(".select('total')");
    expect(adminService).not.toContain(".eq('status', 'completed')");
    expect(adminService).not.toContain(".eq('profile_id', profile.id)");
    expect(adminService).not.toContain("entity_type', 'business'");
    expect(adminService).toContain("merchant_profile_id");
    expect(adminService).toContain("logistics_status");

    const adminGastronomy = read("src/core/admin/services/AdminGastronomyService.ts");
    expect(adminGastronomy).not.toContain("CouponSummaryRow");
    expect(adminGastronomy).not.toContain('.from<CouponSummaryRow>("coupons")');

    const postsQueries = read("src/core/posts/services/posts.queries.ts");
    expect(postsQueries).not.toContain("getPostsByCategory");
    expect(postsQueries).not.toContain("author_profile_id, title, content");
    const postService = read("src/core/posts/services/PostService.ts");
    expect(postService).not.toContain("getPostsByCategory");

    const metrics = read("src/core/metrics/services/MetricsService.ts");
    expect(metrics).not.toContain('.from("rides")');
    expect(metrics).not.toContain('.eq("active", true)');
    expect(metrics).toContain('.eq("is_active", true)');
    expect(metrics).toContain("QUERYABLE_OPEN_RIDE_STATUSES");

    const mobilityQueries = read("src/core/mobility/services/mobility.queries.ts");
    expect(mobilityQueries).not.toContain("cancellation_rate, is_suspended, is_verified");

    const menuQueries = read("src/core/business/services/menu.queries.ts");
    expect(menuQueries).toContain(".in('category_id', categoryIds)");
    expect(menuQueries).toContain(".in('category_id', quotaCategoryIds)");

    const mapGastronomy = read("src/core/maps/services/MapGastronomyLayerRuntimeService.ts");
    expect(mapGastronomy).not.toContain("has_active_gastronomy_profile");
  });
});
