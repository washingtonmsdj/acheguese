import { readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

// Onda 19 — varredura permanente de paridade de AÇÕES dos dois brokers
// com ACTION_TO_RPC que restavam sem trava: admin-notifications-rpc
// (6 ações de leitura do painel de notificações) e admin-pricing-rpc
// (2 ações de escrita de regras de preço). As ondas 16/17/18 fecharam
// community-rpc, communication-rpc e admin-communication-rpc; com esta
// onda, TODOS os brokers ACTION_TO_RPC do repo têm paridade travada.
//
// A cadeia é a mesma das ondas 17/18, com três fronteiras que resolvem
// por nome: (1) o cliente invoca a Edge Function com { action, params };
// ação fora do ACTION_TO_RPC vira 400 "Invalid action". (2) O broker
// chama a RPC com service_role passando nomes de argumentos; chave a
// mais/renomeada vira PGRST202 (a classe que a lane de mobilidade
// provou real na onda 14b dela). (3) O broker lê chaves de
// `params.<chave>` do cliente; chave que um lado escreve e o outro não
// lê é morta em silêncio.
//
// Resultado da auditoria que originou a trava: paridade completa nas
// 8 ações e nas 8 funções, corroborada pelo types.generated.ts.
// Nenhuma divergência real:
// - notificações: as 6 funções nasceram na migration de governança
//   (20260421093000) e nunca foram recriadas nem derrubadas — 1
//   assinatura viva cada, argumentos do broker == parâmetros vigentes
//   ({} nas duas leituras sem argumento);
// - pricing: as 2 funções vigentes são da migration SSOT
//   (20260523124500); o broker envia exatamente os 12 parâmetros da
//   criação (p_is_active é literal `true` do broker — o cliente só
//   chama a ação quando a regra nasce ativa) e os 2 da ativação;
// - modos de pricing idênticos nas três fronteiras (tipo do cliente,
//   PRICING_MODES do broker e CHECK pricing_rules_mode_check do
//   banco): {ride, delivery, mototaxi, motoboy, custom};
// - dinheiro: o portão do broker (finito, 0..100_000) é subconjunto
//   compatível das CHECKs do banco (>= 0 em NUMERIC(10,2)); o broker
//   NÃO confere maximum >= minimum — quem rejeita é a CHECK do banco
//   e o erro volta genérico (desenho declarado, não desencontro de
//   argumentos);
// - rota exclusiva nos dois brokers: as migrations de roteamento
//   (20260707134943 notificações, via loop dinâmico sobre os 6 nomes;
//   20260707140908 pricing, literal) revogam PUBLIC/anon/authenticated
//   e concedem só a service_role; nenhum cliente chama as RPCs direto.

const NOTIF_ACTIONS: Record<string, string> = {
  getSettingsStats: "admin_notifications_get_settings_stats",
  getSettingsUserIds: "admin_notifications_get_settings_user_ids",
  getUserSettings: "admin_notifications_get_user_settings",
  getChannelStats: "admin_notifications_get_channel_stats",
  getTemplateStats: "admin_notifications_get_template_stats",
  getEmailDeliveryAudit: "admin_notifications_get_delivery_audit",
};

const PRICING_ACTIONS: Record<string, string> = {
  activatePricingRule: "activate_pricing_rule",
  createActivePricingRule: "create_active_pricing_rule",
};

const ALL_FUNCTIONS = [
  ...Object.values(NOTIF_ACTIONS),
  ...Object.values(PRICING_ACTIONS),
];

const NOTIF_BROKER_PATH = "supabase/functions/admin-notifications-rpc/index.ts";
const NOTIF_CLIENT_PATH = "src/core/admin/services/AdminNotificationsService.ts";
const PRICING_BROKER_PATH = "supabase/functions/admin-pricing-rpc/index.ts";
const PRICING_CLIENT_PATH = "src/core/pricing/services/PricingService.ts";
const PRICING_TYPES_PATH = "src/core/pricing/types/index.ts";
const TYPES_GENERATED_PATH = "src/integrations/supabase/types.generated.ts";
const NOTIF_GOVERNANCE_MIGRATION =
  "supabase/migrations/20260421093000_admin_notifications_governance_rpc.sql";
const NOTIF_ROUTE_MIGRATION =
  "supabase/migrations/20260707134943_route_admin_notifications_rpcs_through_edge_function.sql";
const PRICING_SSOT_MIGRATION =
  "supabase/migrations/20260523124500_reconcile_pricing_admin_ssot.sql";
const PRICING_ROUTE_MIGRATION =
  "supabase/migrations/20260707140908_route_admin_pricing_rpcs_through_edge_function.sql";

// ---------------------------------------------------------------------------
// Linhagem: definições vigentes e assinaturas vivas (CREATE e DROP em ordem)
// (extratores herdados das ondas 16/17/18, sem mudança de semântica)
// ---------------------------------------------------------------------------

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

function signatureOf(params: RpcParam[]): string {
  return params.map((param) => param.type).join(",");
}

function dropSignature(raw: string): string {
  if (!raw.trim()) return "";
  return splitTopLevel(raw)
    .map((part) => {
      const tokens = part.trim().toLowerCase().split(/\s+/);
      return tokens[tokens.length - 1];
    })
    .join(",");
}

interface LineageEvent {
  index: number;
  kind: "create" | "drop";
  name: string;
  params: RpcParam[];
  body: string;
  signature: string;
}

function extractEvents(sql: string): LineageEvent[] {
  const events: LineageEvent[] = [];
  const createPattern =
    /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:\w+\.)?"?([a-z0-9_]+)"?\s*\(/gi;
  for (const match of sql.matchAll(createPattern)) {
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
    let body = "";
    const asMatch = /AS\s+(\$[A-Za-z_0-9]*\$)/.exec(sql.slice(i, i + 400));
    if (asMatch) {
      const tag = asMatch[1];
      const bodyStart = i + asMatch.index + asMatch[0].length;
      const bodyEnd = sql.indexOf(tag, bodyStart);
      if (bodyEnd > bodyStart) body = sql.slice(bodyStart, bodyEnd);
    }
    events.push({
      index: match.index,
      kind: "create",
      name,
      params,
      body,
      signature: signatureOf(params),
    });
  }
  const dropPattern =
    /DROP\s+FUNCTION\s+(?:IF\s+EXISTS\s+)?(?:\w+\.)?"?([a-z0-9_]+)"?\s*\(([^)]*)\)/gi;
  for (const match of sql.matchAll(dropPattern)) {
    events.push({
      index: match.index,
      kind: "drop",
      name: match[1].toLowerCase(),
      params: [],
      body: "",
      signature: dropSignature(match[2]),
    });
  }
  return events.sort((a, b) => a.index - b.index);
}

let lineageCache: {
  vigente: Map<string, RpcDefinition>;
  liveSignatures: Map<string, Set<string>>;
} | null = null;

function loadLineage() {
  if (lineageCache) return lineageCache;
  const vigente = new Map<string, RpcDefinition>();
  const liveSignatures = new Map<string, Set<string>>();
  const files = readdirSync("supabase/migrations")
    .filter((file) => file.endsWith(".sql"))
    .sort();
  for (const file of files) {
    const sql = stripSqlLineComments(read(`supabase/migrations/${file}`));
    for (const event of extractEvents(sql)) {
      const set = liveSignatures.get(event.name) ?? new Set<string>();
      if (event.kind === "create") {
        set.add(event.signature);
        vigente.set(event.name, {
          file,
          params: event.params,
          body: event.body,
        });
      } else {
        set.delete(event.signature);
        const current = vigente.get(event.name);
        if (current && signatureOf(current.params) === event.signature) {
          vigente.delete(event.name);
        }
      }
      liveSignatures.set(event.name, set);
    }
  }
  lineageCache = { vigente, liveSignatures };
  return lineageCache;
}

// ---------------------------------------------------------------------------
// Extratores de código TS (cliente e broker)
// ---------------------------------------------------------------------------

function extractObjectKeys(
  text: string,
  openBrace: number,
): { keys: string[]; hasSpread: boolean } {
  const keys: string[] = [];
  let hasSpread = false;
  let depth = 0;
  let parenDepth = 0;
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
    if (ch === "(" || ch === "[") {
      parenDepth += 1;
      i += 1;
      continue;
    }
    if (ch === ")" || ch === "]") {
      parenDepth -= 1;
      i += 1;
      continue;
    }
    if (ch === "{") {
      depth += 1;
      if (depth === 1 && parenDepth === 0) expectKey = true;
      i += 1;
      continue;
    }
    if (ch === "}") {
      depth -= 1;
      i += 1;
      if (depth === 0) break;
      continue;
    }
    if (depth === 1 && parenDepth === 0) {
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
        expectKey = false;
      }
    }
    i += 1;
  }
  return { keys, hasSpread };
}

function sliceBetween(text: string, startMarker: string, endMarker: string): string {
  const start = text.indexOf(startMarker);
  if (start < 0) throw new Error(`marcador não encontrado: ${startMarker}`);
  const end = text.indexOf(endMarker, start + startMarker.length);
  if (end < 0) throw new Error(`marcador final não encontrado: ${endMarker}`);
  return text.slice(start, end);
}

function quotedSet(block: string): string[] {
  return [...block.matchAll(/"([A-Za-z_]+)"/g)].map((m) => m[1]).sort();
}

function brokerMapOf(broker: string): Record<string, string> {
  const mapBlock = sliceBetween(broker, "const ACTION_TO_RPC = {", "} as const;");
  const map: Record<string, string> = {};
  for (const match of mapBlock.matchAll(/(\w+):\s*"([a-z_]+)"/g)) {
    map[match[1]] = match[2];
  }
  return map;
}

// Fatia de um `case "ação":` do normalizeRpcParams até o próximo case.
function caseSlice(normalize: string, action: string): string {
  const start = normalize.indexOf(`case "${action}":`);
  if (start < 0) throw new Error(`case não encontrado: ${action}`);
  const next = normalize.indexOf('case "', start + 1);
  return normalize.slice(start, next < 0 ? normalize.length : next);
}

function paramsReads(slice: string): string[] {
  const keys = new Set<string>();
  for (const match of slice.matchAll(/\bparams\.([A-Za-z]+)/g)) {
    keys.add(match[1]);
  }
  return [...keys].sort();
}

// Ações invocadas de fato por um cliente: casa a chamada ao invoke*Rpc
// (com ou sem genérico, inclusive genérico aninhado de um nível) — a
// união de tipos contém os mesmos nomes entre aspas e NÃO é invocação.
function invokedActions(client: string, invokeName: string): string[] {
  const found = new Set<string>();
  const pattern = new RegExp(
    `${invokeName}<(?:[^<>]|<[^<>]*>)*>\\(\\s*"([A-Za-z]+)"|${invokeName}\\(\\s*"([A-Za-z]+)"`,
    "g",
  );
  for (const match of client.matchAll(pattern)) {
    found.add(match[1] ?? match[2]);
  }
  return [...found].sort();
}

// Chaves do objeto de params de uma chamada do cliente (null se a ação
// não é invocada; [] se é invocada sem params).
function callSiteParams(
  client: string,
  invokeName: string,
  action: string,
): string[] | null {
  const pattern = new RegExp(
    `${invokeName}<(?:[^<>]|<[^<>]*>)*>\\(\\s*"${action}"|${invokeName}\\(\\s*"${action}"`,
  );
  const match = pattern.exec(client);
  if (!match) return null;
  const after = client
    .slice(match.index + match[0].length)
    .replace(/^\s+/, "");
  if (after.startsWith(")")) return [];
  if (!after.startsWith(",")) return null;
  const openBrace = client.indexOf("{", match.index + match[0].length);
  return extractObjectKeys(client, openBrace).keys.sort();
}

// ---------------------------------------------------------------------------
// Varredura — admin-notifications-rpc
// ---------------------------------------------------------------------------

describe("varredura de ações do broker admin-notifications-rpc (onda 19)", () => {
  it(
    "cliente x broker: ações, união de tipos e nome da função em paridade exata",
    () => {
      const broker = read(NOTIF_BROKER_PATH);
      const client = read(NOTIF_CLIENT_PATH);

      expect(brokerMapOf(broker)).toEqual(NOTIF_ACTIONS);

      // O broker despacha pelo mapa (com service_role) e rejeita ação fora dele.
      expect(broker.replace(/\s+/g, " ")).toContain(
        ".rpc(ACTION_TO_RPC[safeAction], rpcParams)",
      );
      expect(broker).toContain("!(action in ACTION_TO_RPC)");

      // A união de ações do cliente é exatamente o conjunto do broker.
      const unionStart = client.indexOf("type AdminNotificationsRpcAction =");
      const unionEnd = client.indexOf(";", unionStart);
      const clientActions = quotedSet(client.slice(unionStart, unionEnd));
      expect(clientActions).toEqual(Object.keys(NOTIF_ACTIONS).sort());

      // E o cliente de fato invoca as 6 ações, na função certa.
      expect(invokedActions(client, "invokeAdminNotificationsRpc")).toEqual(
        Object.keys(NOTIF_ACTIONS).sort(),
      );
      expect(client).toContain('functionName: "admin-notifications-rpc"');
    },
    180_000,
  );

  it(
    "cada função do contrato tem exatamente uma assinatura viva, vigente na migration de governança",
    () => {
      const { liveSignatures, vigente } = loadLineage();
      for (const name of Object.values(NOTIF_ACTIONS)) {
        // As 6 nasceram em 20260421093000 e nunca foram recriadas nem
        // derrubadas: CREATE e DROP processados em ordem deixam 1
        // assinatura viva por função.
        expect(liveSignatures.get(name)?.size, name).toBe(1);
        expect(vigente.get(name), name).toBeDefined();
        expect(vigente.get(name)!.file, name).toBe(
          "20260421093000_admin_notifications_governance_rpc.sql",
        );
      }
      expect(read(NOTIF_GOVERNANCE_MIGRATION)).toContain(
        "admin_notifications_get_settings_stats",
      );
    },
    180_000,
  );

  it(
    "broker x banco: os argumentos de cada ação são exatamente os parâmetros vigentes da RPC (e o types.generated corrobora)",
    () => {
      const { vigente } = loadLineage();
      const broker = read(NOTIF_BROKER_PATH);
      const generated = read(TYPES_GENERATED_PATH);
      const normalize = sliceBetween(
        broker,
        "function normalizeRpcParams(",
        "\n}\n",
      );

      const expected: Record<string, string[]> = {
        getSettingsStats: [],
        getSettingsUserIds: ["p_user_ids"],
        getUserSettings: ["p_user_id"],
        getChannelStats: [],
        getTemplateStats: ["p_limit"],
        getEmailDeliveryAudit: [
          "p_limit",
          "p_page",
          "p_search",
          "p_status",
          "p_template",
        ],
      };

      for (const [action, rpc] of Object.entries(NOTIF_ACTIONS)) {
        const slice = caseSlice(normalize, action);
        const returnAt = slice.indexOf("return");
        let keys: string[] = [];
        if (returnAt >= 0) {
          const openBrace = slice.indexOf("{", returnAt);
          keys = extractObjectKeys(slice, openBrace).keys;
        }
        expect([...keys].sort(), action).toEqual(expected[action]);

        const def = vigente.get(rpc)!;
        const declared = def.params.map((param) => param.name).sort();
        expect(declared, rpc).toEqual(expected[action]);
        const required = def.params
          .filter((param) => !param.hasDefault)
          .map((param) => param.name)
          .sort();
        for (const param of required) {
          expect(keys.includes(param), `${rpc} exige ${param}`).toBe(true);
        }

        // O types.generated declara os mesmos nomes de argumentos
        // (Args: never nas duas funções sem argumento).
        const argsBlock = sliceBetween(generated, `${rpc}: {`, "Returns:");
        if (expected[action].length === 0) {
          expect(argsBlock, rpc).toContain("Args: never");
        }
        for (const param of declared) {
          expect(argsBlock, `${rpc} no types.generated`).toContain(param);
        }
      }
    },
    180_000,
  );

  it(
    "cliente x broker: as chaves de params que o cliente envia são exatamente as que o broker lê, por ação",
    () => {
      const broker = read(NOTIF_BROKER_PATH);
      const client = read(NOTIF_CLIENT_PATH);
      const normalize = sliceBetween(
        broker,
        "function normalizeRpcParams(",
        "\n}\n",
      );

      const expectedReads: Record<string, string[]> = {
        getSettingsStats: [],
        getSettingsUserIds: ["userIds"],
        getUserSettings: ["userId"],
        getChannelStats: [],
        getTemplateStats: ["limit"],
        getEmailDeliveryAudit: ["limit", "page", "search", "status", "template"],
      };

      for (const [action, reads] of Object.entries(expectedReads)) {
        expect(paramsReads(caseSlice(normalize, action)), action).toEqual(reads);
      }

      // O cliente envia exatamente essas chaves em cada chamada; as
      // duas leituras sem argumento são invocadas sem params.
      const callKeys = (action: string) =>
        callSiteParams(client, "invokeAdminNotificationsRpc", action);
      expect(callKeys("getSettingsUserIds")).toEqual(["userIds"]);
      expect(callKeys("getUserSettings")).toEqual(["userId"]);
      expect(callKeys("getTemplateStats")).toEqual(["limit"]);
      expect(callKeys("getEmailDeliveryAudit")).toEqual([
        "limit",
        "page",
        "search",
        "status",
        "template",
      ]);
      expect(callKeys("getSettingsStats")).toEqual([]);
      expect(callKeys("getChannelStats")).toEqual([]);
    },
    180_000,
  );

  it(
    "rota exclusiva: a migration de roteamento revoga o acesso direto e concede só a service_role; o cliente não chama as RPCs direto",
    () => {
      const route = stripSqlLineComments(read(NOTIF_ROUTE_MIGRATION));
      const client = read(NOTIF_CLIENT_PATH);

      // O loop dinâmico cobre exatamente os 6 nomes do contrato.
      for (const rpc of Object.values(NOTIF_ACTIONS)) {
        expect(route, rpc).toContain(`'${rpc}'`);
      }
      expect(route).toContain(
        "REVOKE ALL ON FUNCTION %I.%I(%s) FROM PUBLIC, anon, authenticated",
      );
      expect(route).toContain(
        "GRANT EXECUTE ON FUNCTION %I.%I(%s) TO service_role",
      );

      for (const rpc of Object.values(NOTIF_ACTIONS)) {
        expect(client, rpc).not.toContain(rpc);
      }
    },
    180_000,
  );
});

// ---------------------------------------------------------------------------
// Varredura — admin-pricing-rpc
// ---------------------------------------------------------------------------

describe("varredura de ações do broker admin-pricing-rpc (onda 19)", () => {
  it(
    "cliente x broker: ações, união de tipos e nome da função em paridade exata",
    () => {
      const broker = read(PRICING_BROKER_PATH);
      const client = read(PRICING_CLIENT_PATH);

      expect(brokerMapOf(broker)).toEqual(PRICING_ACTIONS);

      expect(broker).toContain("!(action in ACTION_TO_RPC)");
      expect(broker.replace(/\s+/g, " ")).toContain(
        "ACTION_TO_RPC[safeAction], normalized.rpcParams,",
      );

      const unionStart = client.indexOf("type AdminPricingAction =");
      const unionEnd = client.indexOf(";", unionStart);
      const clientActions = quotedSet(client.slice(unionStart, unionEnd));
      expect(clientActions).toEqual(Object.keys(PRICING_ACTIONS).sort());

      expect(invokedActions(client, "invokeAdminPricingRpc")).toEqual(
        Object.keys(PRICING_ACTIONS).sort(),
      );
      expect(client).toContain('ADMIN_PRICING_RPC_FUNCTION = "admin-pricing-rpc"');
    },
    180_000,
  );

  it(
    "cada função do contrato tem exatamente uma assinatura viva, vigente na migration SSOT de pricing",
    () => {
      const { liveSignatures, vigente } = loadLineage();
      for (const name of Object.values(PRICING_ACTIONS)) {
        expect(liveSignatures.get(name)?.size, name).toBe(1);
        expect(vigente.get(name), name).toBeDefined();
        expect(vigente.get(name)!.file, name).toBe(
          "20260523124500_reconcile_pricing_admin_ssot.sql",
        );
      }
    },
    180_000,
  );

  it(
    "broker x banco: os argumentos de cada ação são exatamente os parâmetros vigentes da RPC (e o types.generated corrobora)",
    () => {
      const { vigente } = loadLineage();
      const broker = read(PRICING_BROKER_PATH);
      const generated = read(TYPES_GENERATED_PATH);
      const normalize = sliceBetween(
        broker,
        "function normalizeRpcParams(",
        "\n}\n",
      );

      const expected: Record<string, string[]> = {
        activatePricingRule: ["p_performed_by", "p_rule_id"],
        createActivePricingRule: [
          "p_base_fare",
          "p_is_active",
          "p_maximum_fare",
          "p_metadata",
          "p_minimum_fare",
          "p_mode",
          "p_name",
          "p_performed_by",
          "p_price_per_km",
          "p_price_per_minute",
          "p_valid_from",
          "p_valid_until",
        ],
      };

      for (const [action, rpc] of Object.entries(PRICING_ACTIONS)) {
        const slice = caseSlice(normalize, action);
        const rpcParamsAt = slice.indexOf("rpcParams:");
        const openBrace = slice.indexOf("{", rpcParamsAt);
        const keys = extractObjectKeys(slice, openBrace).keys;
        expect([...keys].sort(), action).toEqual(expected[action]);

        const def = vigente.get(rpc)!;
        const declared = def.params.map((param) => param.name).sort();
        expect(declared, rpc).toEqual(expected[action]);
        const required = def.params
          .filter((param) => !param.hasDefault)
          .map((param) => param.name)
          .sort();
        for (const param of required) {
          expect(keys.includes(param), `${rpc} exige ${param}`).toBe(true);
        }

        const argsBlock = sliceBetween(generated, `${rpc}: {`, "Returns:");
        for (const param of declared) {
          expect(argsBlock, `${rpc} no types.generated`).toContain(param);
        }
      }

      // p_is_active nasce literal `true` no broker: a ação só existe
      // pra regra que nasce ativa (o cliente chama createActive só com
      // rule.isActive; regra inativa nasce por insert direto).
      const createSlice = caseSlice(normalize, "createActivePricingRule");
      expect(createSlice).toContain("p_is_active: true,");
      const client = read(PRICING_CLIENT_PATH);
      expect(client).toContain("if (rule.isActive) {");
    },
    180_000,
  );

  it(
    "cliente x broker: as chaves de params que o cliente envia são exatamente as que o broker lê, por ação",
    () => {
      const broker = read(PRICING_BROKER_PATH);
      const client = read(PRICING_CLIENT_PATH);
      const normalize = sliceBetween(
        broker,
        "function normalizeRpcParams(",
        "\n}\n",
      );

      const expectedReads: Record<string, string[]> = {
        activatePricingRule: ["performedBy", "ruleId"],
        createActivePricingRule: [
          "baseFare",
          "maximumFare",
          "metadata",
          "minimumFare",
          "mode",
          "name",
          "performedBy",
          "pricePerKm",
          "pricePerMinute",
          "validFrom",
          "validUntil",
        ],
      };

      for (const [action, reads] of Object.entries(expectedReads)) {
        expect(paramsReads(caseSlice(normalize, action)), action).toEqual(reads);
      }

      // activate: o cliente envia { ruleId, performedBy }.
      const activateCall = sliceBetween(
        client,
        'invokeAdminPricingRpc<null>("activatePricingRule", {',
        "});",
      );
      expect(activateCall).toContain("ruleId,");
      expect(activateCall).toContain("performedBy,");

      // create: o cliente envia exatamente as 11 chaves que o broker lê.
      const createAt = client.indexOf('"createActivePricingRule",');
      const openBrace = client.indexOf("{", createAt);
      const createKeys = extractObjectKeys(client, openBrace).keys.sort();
      expect(createKeys).toEqual(expectedReads.createActivePricingRule);
    },
    180_000,
  );

  it(
    "valores: modos idênticos nas três fronteiras e dinheiro do broker subconjunto das CHECKs do banco",
    () => {
      const broker = read(PRICING_BROKER_PATH);
      const types = read(PRICING_TYPES_PATH);
      const ssot = stripSqlLineComments(read(PRICING_SSOT_MIGRATION));

      const expectedModes = ["custom", "delivery", "motoboy", "mototaxi", "ride"];

      const typeBlock = sliceBetween(types, "export type PricingMode =", ";");
      const clientModes = [...typeBlock.matchAll(/'([a-z]+)'/g)]
        .map((m) => m[1])
        .sort();
      expect(clientModes).toEqual(expectedModes);

      const setBlock = sliceBetween(broker, "const PRICING_MODES = new Set([", "]);");
      expect(quotedSet(setBlock)).toEqual(expectedModes);

      expect(ssot).toContain(
        "CHECK (mode IN ('ride', 'delivery', 'mototaxi', 'motoboy', 'custom'))",
      );

      // Dinheiro: o broker exige finito em [0, 100_000] — subconjunto
      // das colunas NUMERIC(10,2) com CHECK >= 0 do banco.
      expect(broker).toContain("const MAX_MONEY_VALUE = 100_000;");
      expect(broker).toContain("value > MAX_MONEY_VALUE");
      for (const column of [
        "base_fare",
        "price_per_km",
        "price_per_minute",
        "minimum_fare",
      ]) {
        expect(ssot, column).toContain(
          `${column} NUMERIC(10,2) NOT NULL CHECK (${column} >= 0)`,
        );
      }
      // maximum >= minimum é CHECK do banco, não do broker (declarado).
      expect(ssot).toContain(
        "CHECK (maximum_fare IS NULL OR maximum_fare >= minimum_fare)",
      );
    },
    180_000,
  );

  it(
    "rota exclusiva: a migration de roteamento revoga o acesso direto e concede só a service_role; o cliente não chama as RPCs direto",
    () => {
      const route = stripSqlLineComments(read(PRICING_ROUTE_MIGRATION));
      const client = read(PRICING_CLIENT_PATH);

      expect(route).toContain(
        "REVOKE ALL ON FUNCTION public.activate_pricing_rule(UUID, UUID)",
      );
      expect(route).toContain(
        "GRANT EXECUTE ON FUNCTION public.activate_pricing_rule(UUID, UUID)",
      );
      expect(route).toContain(
        "REVOKE ALL ON FUNCTION public.create_active_pricing_rule(",
      );
      expect(route).toContain(
        "GRANT EXECUTE ON FUNCTION public.create_active_pricing_rule(",
      );
      expect(route).toContain("FROM PUBLIC, anon, authenticated;");
      expect(route).toContain("TO service_role;");

      for (const rpc of Object.values(PRICING_ACTIONS)) {
        expect(client, rpc).not.toContain(rpc);
      }
    },
    180_000,
  );
});
