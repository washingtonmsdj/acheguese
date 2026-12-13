import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

// Onda 16 — varredura permanente de ARGUMENTOS de RPC do domínio de
// comunidade (app x linhagem), um nível abaixo das ondas 12/13.
//
// As ondas 12/13 travaram a EXISTÊNCIA das funções chamadas. Esta onda
// trava a paridade de argumentos: o PostgREST resolve RPC por nome +
// nomes dos argumentos, então uma chave a mais ou renomeada vira
// PGRST202 (função não encontrada) e um parâmetro obrigatório ausente
// vira erro — a classe que a lane de mobilidade provou real na onda 14b
// dela (broker chamava a wrapper com 4 argumentos; a vigente declara 3).
//
// Escopo declarado: as 22 funções do domínio de comunidade chamadas pelo
// app (incl. enquetes/grupos, que vivem em core/posts e core/social) e
// pelo broker community-rpc. Fora do escopo, com motivo:
// - communication-rpc (broker do módulo territorial de comunicação,
//   irmão, não comunidade) e has_current_active_ban (módulo trust);
// - os corpos das funções: só assinatura, leituras de payload e os
//   contratos de valor declarados abaixo.
//
// Resultado da auditoria que originou a trava: paridade completa nas 22
// funções, nenhuma sobrecarga viva. As únicas dívidas são chaves de
// payload mortas, declaradas com conjunto exato nos testes de payload.

interface RpcParam {
  name: string;
  type: string;
  hasDefault: boolean;
}

interface RpcDefinition {
  file: string;
  params: RpcParam[];
  body: string;
}

const COMMUNITY_RPC_FUNCTIONS = [
  "cast_community_poll_vote",
  "consume_community_edge_rate_limit",
  "create_community_alert",
  "create_community_issue",
  "create_post_with_poll",
  "get_community_alert_admin_stats",
  "get_community_group_by_id",
  "get_community_issue_admin_stats",
  "get_community_moderation_stats",
  "get_community_poll_for_post",
  "get_community_rpc_operational_metrics",
  "get_community_rpc_slo_status",
  "list_community_alert_audit",
  "list_community_groups_page",
  "list_community_issue_audit",
  "list_community_social_audit_events",
  "mark_best_answer",
  "mutate_community_alert",
  "mutate_community_issue",
  "review_community_content_reports",
  "toggle_community_issue_support",
  "toggle_question_answer_like",
] as const;

// ---------------------------------------------------------------------------
// Linhagem: definições vigentes e sobrecargas
// ---------------------------------------------------------------------------

function stripSqlLineComments(sql: string): string {
  return sql.replace(/--[^\n]*/g, "");
}

function splitTopLevel(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of text) {
    if (ch === "(") depth += 1;
    if (ch === ")") depth -= 1;
    if (ch === "," && depth === 0) {
      parts.push(current);
      current = "";
      continue;
    }
    current += ch;
  }
  if (current.trim()) parts.push(current);
  return parts;
}

function parseParams(raw: string): RpcParam[] {
  if (!raw.trim()) return [];
  return splitTopLevel(raw).map((part) => {
    const tokens = part.trim().split(/\s+/);
    let index = 0;
    if (/^(IN|OUT|INOUT|VARIADIC)$/i.test(tokens[0])) index = 1;
    const name = tokens[index].replace(/"/g, "").toLowerCase();
    const rest = tokens.slice(index + 1).join(" ");
    const defaultAt = rest.search(/\bDEFAULT\b|:=/i);
    const type = (defaultAt >= 0 ? rest.slice(0, defaultAt) : rest)
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ");
    return { name, type, hasDefault: defaultAt >= 0 };
  });
}

function extractDefinitions(sql: string): Array<{
  name: string;
  params: RpcParam[];
  body: string;
}> {
  const out: Array<{ name: string; params: RpcParam[]; body: string }> = [];
  const pattern =
    /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:\w+\.)?"?([a-z0-9_]+)"?\s*\(/gi;
  for (const match of sql.matchAll(pattern)) {
    const name = match[1].toLowerCase();
    let i = match.index + match[0].length;
    const start = i;
    let depth = 1;
    while (i < sql.length && depth > 0) {
      if (sql[i] === "(") depth += 1;
      else if (sql[i] === ")") depth -= 1;
      i += 1;
    }
    const params = parseParams(sql.slice(start, i - 1));
    // Corpo: da tag de dollar-quote do AS até o fechamento da mesma tag.
    let body = "";
    const asMatch = /AS\s+(\$[A-Za-z_0-9]*\$)/.exec(sql.slice(i, i + 400));
    if (asMatch) {
      const tag = asMatch[1];
      const bodyStart = i + asMatch.index + asMatch[0].length;
      const bodyEnd = sql.indexOf(tag, bodyStart);
      if (bodyEnd > bodyStart) body = sql.slice(bodyStart, bodyEnd);
    }
    out.push({ name, params, body });
  }
  return out;
}

// A linhagem define algumas funções duas vezes no mesmo arquivo: a
// implementação em schema privado e o invólucro público fino que só
// repassa (LANGUAGE sql, corpo "SELECT private.<nome>(...)"). A
// assinatura vigente é a do invólucro (é ele que o app chama), mas o
// contrato de payload/valores vive na implementação — o corpo útil é o
// último que não é um repasse puro.
function isForwardingBody(body: string): boolean {
  return /^\s*SELECT\s+(private|public)\.[a-z0-9_]+\s*\(/i.test(body);
}

let lineageCache: {
  vigente: Map<string, RpcDefinition>;
  typeSignatures: Map<string, Set<string>>;
} | null = null;

function loadLineage() {
  if (lineageCache) return lineageCache;
  const vigente = new Map<string, RpcDefinition>();
  const typeSignatures = new Map<string, Set<string>>();
  const files = readdirSync("supabase/migrations")
    .filter((file) => file.endsWith(".sql"))
    .sort();
  for (const file of files) {
    const sql = stripSqlLineComments(read(`supabase/migrations/${file}`));
    for (const def of extractDefinitions(sql)) {
      const previous = vigente.get(def.name);
      const body =
        previous && isForwardingBody(def.body) && !isForwardingBody(previous.body)
          ? previous.body
          : def.body;
      vigente.set(def.name, { file, params: def.params, body });
      const signature = def.params.map((param) => param.type).join(",");
      const set = typeSignatures.get(def.name) ?? new Set<string>();
      set.add(signature);
      typeSignatures.set(def.name, set);
    }
  }
  lineageCache = { vigente, typeSignatures };
  return lineageCache;
}

// ---------------------------------------------------------------------------
// App: chamadas .rpc com as chaves dos argumentos
// ---------------------------------------------------------------------------

interface RpcCall {
  file: string;
  name: string;
  keys: string[];
  hasSpread: boolean;
  hasArgs: boolean;
}

function listProductionSources(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listProductionSources(path));
      continue;
    }
    if (!/\.tsx?$/.test(entry.name)) continue;
    if (/\.(spec|test)\.tsx?$/.test(entry.name)) continue;
    if (entry.name === "types.generated.ts") continue;
    out.push(path);
  }
  return out;
}

// Extrai as chaves de profundidade 1 de um literal de objeto, com
// consciência de strings/templates para não contar chaves dentro delas.
// Máquina de estados: em profundidade 1, chave só é esperada logo após
// "{" ou "," — identificador em posição de valor (ex.: o `null` de
// `content_intent: x ?? null`) nunca vira chave.
function extractObjectKeys(text: string, openBrace: number): {
  keys: string[];
  hasSpread: boolean;
} {
  const keys: string[] = [];
  let hasSpread = false;
  let depth = 0;
  let i = openBrace;
  let quote: string | null = null;
  let expectKey = false;
  while (i < text.length) {
    const ch = text[i];
    if (quote) {
      if (ch === "\\") i += 1;
      else if (ch === quote) quote = null;
      i += 1;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      i += 1;
      continue;
    }
    if (ch === "{") {
      depth += 1;
      if (depth === 1) expectKey = true;
      i += 1;
      continue;
    }
    if (ch === "}") {
      depth -= 1;
      i += 1;
      if (depth === 0) break;
      continue;
    }
    if (depth === 1) {
      if (ch === ",") {
        expectKey = true;
        i += 1;
        continue;
      }
      if (expectKey && text.startsWith("...", i)) {
        hasSpread = true;
        expectKey = false;
        i += 3;
        continue;
      }
      if (expectKey) {
        if (/\s/.test(ch)) {
          i += 1;
          continue;
        }
        const ident = /^([A-Za-z_$][A-Za-z0-9_$]*)\s*(:|,|})/.exec(
          text.slice(i, i + 80),
        );
        if (ident) {
          keys.push(ident[1]);
          expectKey = ident[2] !== ":";
          i += ident[1].length;
          continue;
        }
        // Chave entre aspas ou numérica: não ocorre nas chamadas do
        // domínio; se surgir, a posição de chave termina no ":".
        expectKey = false;
      }
    }
    i += 1;
  }
  return { keys, hasSpread };
}

function extractRpcCalls(text: string, file: string): RpcCall[] {
  const calls: RpcCall[] = [];
  const pattern = /\.rpc\(\s*['"]([a-z0-9_]+)['"]/g;
  for (const match of text.matchAll(pattern)) {
    let i = match.index + match[0].length;
    while (i < text.length && /\s/.test(text[i])) i += 1;
    if (text[i] === ")") {
      calls.push({ file, name: match[1], keys: [], hasSpread: false, hasArgs: false });
      continue;
    }
    if (text[i] === ",") {
      i += 1;
      while (i < text.length && /\s/.test(text[i])) i += 1;
      if (text[i] === "{") {
        const { keys, hasSpread } = extractObjectKeys(text, i);
        calls.push({ file, name: match[1], keys, hasSpread, hasArgs: true });
        continue;
      }
    }
    calls.push({ file, name: match[1], keys: [], hasSpread: false, hasArgs: true });
  }
  return calls;
}

function collectAppCalls(): RpcCall[] {
  const wanted = new Set<string>(COMMUNITY_RPC_FUNCTIONS);
  const calls: RpcCall[] = [];
  for (const file of listProductionSources("src")) {
    for (const call of extractRpcCalls(read(file), file)) {
      if (wanted.has(call.name)) calls.push(call);
    }
  }
  return calls;
}

// O mutate_community_issue recebe ...params vindos do helper privado
// mutateIssue: as chaves nascem nos chamadores do helper, no mesmo
// arquivo. A união dessas chaves + as literais da chamada é o contrato.
function collectMutateIssueKeys(): string[] {
  const file = "src/core/community-issues/services/CommunityIssueService.ts";
  const text = read(file);
  const keys = new Set<string>();
  const helperPattern =
    /mutateIssue\(\s*"[a-z_]+",\s*[^,]+?,\s*\{([\s\S]*?)\}\s*\)/g;
  for (const match of text.matchAll(helperPattern)) {
    for (const keyMatch of match[1].matchAll(/([A-Za-z_$][A-Za-z0-9_$]*)\s*:/g)) {
      keys.add(keyMatch[1]);
    }
  }
  return [...keys];
}

function payloadReads(body: string): string[] {
  const keys = new Set<string>();
  for (const match of body.matchAll(/payload\s*->>?\s*'([a-z_]+)'/g)) {
    keys.add(match[1]);
  }
  return [...keys].sort();
}

function interfaceKeys(path: string, interfaceName: string): string[] {
  const text = read(path);
  const start = text.indexOf(`interface ${interfaceName} {`);
  if (start < 0) throw new Error(`interface ${interfaceName} não encontrada`);
  const end = text.indexOf("\n}", start);
  const block = text.slice(start, end);
  const keys: string[] = [];
  for (const match of block.matchAll(/^\s*([a-z_]+)\??:/gm)) {
    keys.push(match[1]);
  }
  return keys.sort();
}

// ---------------------------------------------------------------------------
// Varredura
// ---------------------------------------------------------------------------

describe("varredura de argumentos de RPC da comunidade (onda 16)", () => {
  it(
    "toda função do domínio tem exatamente uma assinatura de tipos na linhagem (sem sobrecarga viva)",
    () => {
      const { typeSignatures } = loadLineage();
      for (const name of COMMUNITY_RPC_FUNCTIONS) {
        expect(typeSignatures.get(name)?.size, name).toBe(1);
      }
    },
    180_000,
  );

  it(
    "o inventário de chamadas do app é exatamente o conjunto declarado",
    () => {
      const calls = collectAppCalls();
      const names = [...new Set(calls.map((call) => call.name))].sort();
      const declaredInApp = COMMUNITY_RPC_FUNCTIONS.filter(
        (name) =>
          name !== "consume_community_edge_rate_limit" &&
          name !== "create_community_alert",
      ).sort();
      expect(names).toEqual(declaredInApp);
    },
    180_000,
  );

  it(
    "cada chamada do app usa só argumentos da assinatura vigente e cobre os obrigatórios",
    () => {
      const { vigente } = loadLineage();
      const calls = collectAppCalls();
      const mutateIssueKeys = collectMutateIssueKeys();
      expect(mutateIssueKeys.length).toBeGreaterThan(0);
      for (const call of calls) {
        const def = vigente.get(call.name);
        expect(def, `${call.name} sem definição vigente`).toBeDefined();
        const declared = new Set(def!.params.map((param) => param.name));
        const required = def!.params
          .filter((param) => !param.hasDefault)
          .map((param) => param.name);
        let keys = call.keys;
        if (call.hasSpread) {
          expect(call.name).toBe("mutate_community_issue");
          keys = [...new Set([...call.keys, ...mutateIssueKeys])];
        }
        for (const key of keys) {
          expect(
            declared.has(key),
            `${call.file}: ${call.name} não declara o argumento ${key}`,
          ).toBe(true);
        }
        for (const param of required) {
          expect(
            keys.includes(param),
            `${call.file}: ${call.name} exige ${param}`,
          ).toBe(true);
        }
      }
    },
    180_000,
  );

  it(
    "broker community-rpc: ações e argumentos em paridade com o cliente e com o banco",
    () => {
      const { vigente } = loadLineage();
      const broker = read("supabase/functions/community-rpc/index.ts");
      const client = read("src/core/community/services/CommunityRpcService.ts");

      expect(broker).toContain("createAlert: true");
      expect(client).toContain('"createAlert"');
      expect(client).toContain('"community-rpc"');

      const brokerCalls = extractRpcCalls(broker, "community-rpc/index.ts");
      const byName = new Map(brokerCalls.map((call) => [call.name, call]));
      expect([...byName.keys()].sort()).toEqual([
        "consume_community_edge_rate_limit",
        "create_community_alert",
      ]);
      for (const call of brokerCalls) {
        const def = vigente.get(call.name)!;
        const declared = new Set(def.params.map((param) => param.name));
        const required = def.params
          .filter((param) => !param.hasDefault)
          .map((param) => param.name);
        for (const key of call.keys) expect(declared.has(key), key).toBe(true);
        for (const param of required) {
          expect(call.keys.includes(param), param).toBe(true);
        }
      }
    },
    180_000,
  );

  it(
    "payload de create_community_issue: chaves lidas pelo banco == chaves do tipo do app",
    () => {
      const { vigente } = loadLineage();
      const body = vigente.get("create_community_issue")!.body;
      const appKeys = interfaceKeys(
        "src/core/community-issues/domain/types.ts",
        "CreateIssuePayload",
      );
      expect(payloadReads(body)).toEqual(appKeys);
    },
    180_000,
  );

  it(
    "payload de create_community_alert: banco lê subconjunto do app; campos mortos são a dívida declarada",
    () => {
      const { vigente } = loadLineage();
      const body = vigente.get("create_community_alert")!.body;
      const appKeys = interfaceKeys(
        "src/core/community/alerts/domain/types.ts",
        "CreateAlertPayload",
      );
      const dbReads = payloadReads(body).filter(
        (key) => key !== "_actor_user_id",
      );
      // title é a única chave lida sem ser enviada: é opcional por
      // desenho — a função deriva o título da categoria quando ele não
      // vem (COALESCE travado abaixo).
      expect(body).toContain(
        "COALESCE(NULLIF(btrim(COALESCE(payload->>'title', '')), ''), v_category)",
      );
      const dbReadsRequired = dbReads.filter((key) => key !== "title");
      for (const key of dbReadsRequired) {
        expect(appKeys.includes(key), `banco lê ${key} e o app não envia`).toBe(
          true,
        );
      }
      // Dívida declarada: o formulário coleta e o serviço envia 4 campos
      // que nenhuma versão da função jamais leu (sem coluna no INSERT
      // vigente). Persistir ou remover do formulário é decisão de
      // produto; se um dos lados mudar, esta lista muda junto.
      const dead = appKeys.filter((key) => !dbReads.includes(key)).sort();
      expect(dead).toEqual([
        "is_happening_now",
        "seen_personally",
        "started_at_approx",
        "still_risky",
      ]);
    },
    180_000,
  );

  it(
    "payload de create_post_with_poll: banco lê subconjunto do app; display_format é a única chave morta e o banco grava o mesmo literal",
    () => {
      const { vigente } = loadLineage();
      const def = vigente.get("create_post_with_poll")!;
      const mutations = read("src/core/posts/services/polls.mutations.ts");
      const payloadAt = mutations.indexOf("const payload");
      const openBrace = mutations.indexOf("{", payloadAt);
      const { keys } = extractObjectKeys(mutations, openBrace);
      const appKeys = [...new Set(keys)].sort();
      const dbReads = payloadReads(def.body);
      for (const key of dbReads) {
        expect(appKeys.includes(key), `banco lê ${key} e o app não envia`).toBe(
          true,
        );
      }
      const dead = appKeys.filter((key) => !dbReads.includes(key)).sort();
      expect(dead).toEqual(["display_format"]);
      // O banco ignora a chave e grava o literal 'poll_card' — o mesmo
      // valor que o app envia. Se um dos dois mudar, revisar o contrato.
      expect(def.body).toContain("'poll_card'");
      expect(mutations).toContain('display_format: "poll_card"');
    },
    180_000,
  );

  it(
    "contratos de valor de alerta: categorias e comprimentos idênticos nos dois lados",
    () => {
      const { vigente } = loadLineage();
      const body = vigente.get("create_community_alert")!.body;
      const schema = read(
        "src/core/community/alerts/schemas/alertSchema.ts",
      );
      const config = read("src/core/community/alerts/config/alertConfig.ts");

      const dbCategories = [
        ...body.matchAll(/v_category NOT IN \(([\s\S]*?)\)/g)].flatMap(
        (match) => [...match[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]),
      );
      const appCategoriesBlock = schema.slice(
        schema.indexOf("VALID_CATEGORIES"),
        schema.indexOf("] as const", schema.indexOf("VALID_CATEGORIES")),
      );
      const appCategories = [...appCategoriesBlock.matchAll(/"([a-z_]+)"/g)]
        .map((m) => m[1])
        .sort();
      expect(dbCategories.sort()).toEqual(appCategories);
      expect(body).toContain("BETWEEN 20 AND 280");
      expect(config).toContain("DESCRIPTION_MIN_LENGTH: 20");
      expect(config).toContain("DESCRIPTION_MAX_LENGTH: 280");
    },
    180_000,
  );

  it(
    "contratos de valor de issue: categorias, prioridades e comprimentos idênticos nos dois lados",
    () => {
      const { vigente } = loadLineage();
      const body = vigente.get("create_community_issue")!.body;
      const schema = read(
        "src/core/community-issues/schemas/issueSchema.ts",
      );
      const config = read("src/core/community-issues/config/issueConfig.ts");

      const dbCategories = [
        ...body.matchAll(/v_category NOT IN \(([\s\S]*?)\)/g)].flatMap(
        (match) => [...match[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]),
      );
      const appCategoriesBlock = schema.slice(
        schema.indexOf("VALID_CATEGORIES"),
        schema.indexOf("] as const", schema.indexOf("VALID_CATEGORIES")),
      );
      const appCategories = [...appCategoriesBlock.matchAll(/"([a-z_]+)"/g)]
        .map((m) => m[1])
        .sort();
      expect(dbCategories.sort()).toEqual(appCategories);
      expect(body).toContain("BETWEEN 10 AND 100");
      expect(body).toContain("BETWEEN 20 AND 500");
      expect(config).toContain("TITLE_MIN_LENGTH: 10");
      expect(config).toContain("TITLE_MAX_LENGTH: 100");
      expect(config).toContain("DESCRIPTION_MIN_LENGTH: 20");
      expect(config).toContain("DESCRIPTION_MAX_LENGTH: 500");
      for (const priority of ["baixa", "media", "alta", "urgente"]) {
        expect(body).toContain(`'${priority}'`);
        expect(schema).toContain(`"${priority}"`);
      }
    },
    180_000,
  );
});
