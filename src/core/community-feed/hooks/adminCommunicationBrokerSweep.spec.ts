import { readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

// Onda 18 — varredura permanente de paridade de AÇÕES do broker
// admin-communication-rpc (cliente x broker x banco), o broker irmão
// que a onda 17 registrou como próximo candidato.
//
// A cadeia tem três fronteiras e todas resolvem por nome: (1) o
// cliente admin invoca a Edge Function "admin-communication-rpc" com
// { action, params } via invokeSupabaseBroker; ação fora do
// ACTION_TO_RPC do broker vira 400 "Invalid action". (2) O broker
// chama a RPC com service_role passando nomes de argumentos; chave a
// mais/renomeada vira PGRST202 (a classe que a lane de mobilidade
// provou real na onda 14b dela). (3) Na ação de aprovação, a RPC lê
// chaves de um payload jsonb montado pelo broker a partir do payload
// do cliente; chave que um lado escreve e o outro não lê é morta em
// silêncio.
//
// Resultado da auditoria que originou a trava: paridade completa nas
// 2 ações e nas 2 funções, corroborada pelo types.generated.ts.
// Nenhuma divergência real:
// - a assinatura antiga de rejeição (uuid, text) foi derrubada na
//   migration que criou a vigente (uuid, text, uuid) — processando
//   CREATE e DROP em ordem, resta exatamente 1 assinatura viva;
// - os comprimentos (slug 120, legal_name 160, admin_notes 1000 nas
//   duas ações) são portão ÚNICO do broker: as colunas do banco são
//   text sem CHECK de teto e o serviço/página do cliente não impõem
//   teto nenhum — desenho declarado e travado abaixo. O slug é a
//   exceção com portão duplo compatível: a política de identidade do
//   cliente normaliza em kebab-case com teto 100 (<= 120 do broker) e
//   o mesmo alfabeto do isSafeSlug do broker e da CHECK do banco;
// - os grants vigentes são service_role apenas e nenhum chamador do
//   cliente chama as RPCs direto — o broker é a rota exclusiva, como
//   a migration de roteamento declara.

const BROKER_ACTIONS: Record<string, string> = {
  approveRequest: "admin_approve_communication_channel",
  rejectRequest: "admin_reject_communication_channel_request",
};

const ALL_FUNCTIONS = Object.values(BROKER_ACTIONS);

const BROKER_PATH = "supabase/functions/admin-communication-rpc/index.ts";
const CLIENT_PATH =
  "src/core/communication-territorial/services/AdminCommunicationTerritorialService.ts";
const SLUG_POLICY_PATH =
  "src/core/public-identity/policies/CommunicationChannelIdentityPolicy.ts";
const TYPES_GENERATED_PATH = "src/integrations/supabase/types.generated.ts";
const MVP_MIGRATION =
  "supabase/migrations/20260515090000_create_communication_territorial_mvp.sql";
const ROUTE_MIGRATION =
  "supabase/migrations/20260707143712_route_admin_communication_rpcs_through_edge_function.sql";

// ---------------------------------------------------------------------------
// Linhagem: definições vigentes e assinaturas vivas (CREATE e DROP em ordem)
// (extratores herdados das ondas 16/17, sem mudança de semântica)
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

function payloadReads(body: string): string[] {
  const keys = new Set<string>();
  for (const match of body.matchAll(
    /\b(?:v_)?payload\s*(?:->|->>|\?)\s*'([a-z_]+)'/g,
  )) {
    keys.add(match[1]);
  }
  return [...keys].sort();
}

// Chaves que o broker lê de `input.<chave>` numa fatia.
function brokerInputReads(slice: string): string[] {
  const keys = new Set<string>();
  for (const match of slice.matchAll(/\binput\.([a-z_]+)/g)) {
    keys.add(match[1]);
  }
  return [...keys].sort();
}

// ---------------------------------------------------------------------------
// Varredura
// ---------------------------------------------------------------------------

describe("varredura de ações do broker admin-communication-rpc (onda 18)", () => {
  it(
    "cliente x broker: ações, união de tipos e nome da função em paridade exata",
    () => {
      const broker = read(BROKER_PATH);
      const client = read(CLIENT_PATH);

      const mapBlock = sliceBetween(broker, "const ACTION_TO_RPC = {", "} as const;");
      const brokerMap: Record<string, string> = {};
      for (const match of mapBlock.matchAll(/(\w+):\s*"([a-z_]+)"/g)) {
        brokerMap[match[1]] = match[2];
      }
      expect(brokerMap).toEqual(BROKER_ACTIONS);

      // O broker despacha pelo mapa (com service_role) e rejeita ação fora dele.
      expect(broker.replace(/\s+/g, " ")).toContain(
        "supabaseAdmin.rpc( ACTION_TO_RPC[safeAction], rpcParams, )",
      );
      expect(broker).toContain("!(action in ACTION_TO_RPC)");

      // A união de ações do cliente é exatamente o conjunto do broker.
      const unionStart = client.indexOf("type AdminCommunicationAction =");
      const unionEnd = client.indexOf(";", unionStart);
      const clientActions = quotedSet(client.slice(unionStart, unionEnd));
      expect(clientActions).toEqual(Object.keys(BROKER_ACTIONS).sort());

      // E o cliente de fato invoca as 2 ações, na função certa.
      const invoked = new Set<string>();
      for (const match of client.matchAll(
        /invokeAdminCommunicationRpc\(\s*"([A-Za-z]+)"/g,
      )) {
        invoked.add(match[1]);
      }
      expect([...invoked].sort()).toEqual(Object.keys(BROKER_ACTIONS).sort());
      expect(client).toContain(
        'ADMIN_COMMUNICATION_RPC_FUNCTION = "admin-communication-rpc"',
      );
    },
    180_000,
  );

  it(
    "cada função do contrato tem exatamente uma assinatura viva na linhagem (sem sobrecarga viva)",
    () => {
      const { liveSignatures, vigente } = loadLineage();
      for (const name of ALL_FUNCTIONS) {
        // admin_reject_communication_channel_request teve a assinatura
        // (uuid, text) derrubada na migration de roteamento que criou
        // a vigente (uuid, text, uuid): o DROP é processado em ordem,
        // então só 1 assinatura resta viva.
        expect(liveSignatures.get(name)?.size, name).toBe(1);
        expect(vigente.get(name), name).toBeDefined();
        expect(vigente.get(name)!.file, name).toBe(
          "20260707143712_route_admin_communication_rpcs_through_edge_function.sql",
        );
      }
    },
    180_000,
  );

  it(
    "broker x banco: os argumentos de cada ação são exatamente os parâmetros vigentes da RPC (e o types.generated corrobora)",
    () => {
      const { vigente } = loadLineage();
      const broker = read(BROKER_PATH);
      const generated = read(TYPES_GENERATED_PATH);
      const normalize = sliceBetween(
        broker,
        "function normalizeRpcParams(",
        "\n}\n",
      );

      const expected: Record<string, string[]> = {
        approveRequest: ["payload", "request_id"],
        rejectRequest: ["admin_notes", "admin_user_id", "request_id"],
      };

      for (const [action, rpc] of Object.entries(BROKER_ACTIONS)) {
        const caseStart = normalize.indexOf(`case "${action}":`);
        expect(caseStart, action).toBeGreaterThanOrEqual(0);
        const returnAt = normalize.indexOf("return", caseStart);
        const openBrace = normalize.indexOf("{", returnAt);
        const { keys } = extractObjectKeys(normalize, openBrace);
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

        // O types.generated declara os mesmos nomes de argumentos.
        const argsBlock = sliceBetween(
          generated,
          `${rpc}: {`,
          "Returns:",
        );
        for (const param of declared) {
          expect(argsBlock, `${rpc} no types.generated`).toContain(
            `${param}`,
          );
        }
      }
    },
    180_000,
  );

  it(
    "payload de admin_approve_communication_channel: chaves do broker == chaves lidas pelo banco (igualdade)",
    () => {
      const { vigente } = loadLineage();
      const broker = read(BROKER_PATH);
      const builder = sliceBetween(
        broker,
        "function cleanApprovePayload(",
        "\n}\n",
      );
      // O payload nasce com admin_user_id (do JWT validado pelo broker,
      // nunca do cliente) e ganha as chaves opcionais por atribuição.
      const brokerKeys = new Set<string>();
      const literalAt = builder.indexOf("const payload");
      const openBrace = builder.indexOf("{", literalAt);
      for (const key of extractObjectKeys(builder, openBrace).keys) {
        brokerKeys.add(key);
      }
      for (const match of builder.matchAll(/\bpayload\.([a-z_]+)\s*=/g)) {
        brokerKeys.add(match[1]);
      }
      const dbReads = payloadReads(
        vigente.get("admin_approve_communication_channel")!.body,
      );
      expect([...brokerKeys].sort()).toEqual(dbReads);
      expect(dbReads).toEqual(
        ["admin_notes", "admin_user_id", "legal_name", "slug"],
      );
    },
    180_000,
  );

  it(
    "cliente x broker: payload de aprovação e parâmetros das duas ações em paridade",
    () => {
      const broker = read(BROKER_PATH);
      const client = read(CLIENT_PATH);

      // Payload de aprovação: chaves do tipo do cliente == chaves que o
      // broker lê do input (o admin_user_id é do broker, não do cliente).
      const payloadType = sliceBetween(client, "payload: {", "} = {}");
      // Só chaves opcionais do tipo (slug?:/legal_name?:/admin_notes?:) —
      // o "payload:" do próprio marcador de abertura fica fora.
      const typeKeys = [...payloadType.matchAll(/([a-z_]+)\?:/g)]
        .map((m) => m[1])
        .sort();
      const builder = sliceBetween(
        broker,
        "function cleanApprovePayload(",
        "\n}\n",
      );
      expect(typeKeys).toEqual(brokerInputReads(builder));
      expect(typeKeys).toEqual(["admin_notes", "legal_name", "slug"]);

      // O requestId chega pelo mesmo requireUuid nas duas ações, com
      // alias snake_case aceito.
      expect(broker).toContain(
        'requireUuid(params.requestId ?? params.request_id, "requestId")',
      );

      // approve: o cliente envia { requestId, payload }.
      const approveCall = sliceBetween(
        client,
        'invokeAdminCommunicationRpc("approveRequest", {',
        "});",
      );
      expect(approveCall).toContain("requestId,");
      expect(approveCall).toContain("payload: sanitizedPayload,");

      // reject: o cliente envia { requestId, adminNotes } e o broker lê
      // adminNotes com alias admin_notes.
      const rejectCall = sliceBetween(
        client,
        'invokeAdminCommunicationRpc("rejectRequest", {',
        "});",
      );
      expect(rejectCall).toContain("requestId,");
      expect(rejectCall).toContain("adminNotes,");
      expect(broker).toContain(
        "params.adminNotes ?? params.admin_notes",
      );
    },
    180_000,
  );

  it(
    "comprimentos: o broker é o portão único de teto (slug 120, legal_name 160, admin_notes 1000); o slug do cliente é subconjunto compatível",
    () => {
      const broker = read(BROKER_PATH);
      const policy = read(SLUG_POLICY_PATH);
      const mvp = stripSqlLineComments(read(MVP_MIGRATION));

      // Tetos declarados no broker.
      expect(broker).toContain('cleanOptionalText(value, "slug", 120)');
      expect(broker).toContain(
        'cleanOptionalText(input.legal_name, "legal_name", 160)',
      );
      expect(broker).toContain(
        'cleanOptionalText(input.admin_notes, "admin_notes", 1_000)',
      );
      expect(broker).toContain(
        'cleanOptionalText(params.adminNotes ?? params.admin_notes, "adminNotes", 1_000)',
      );

      // O banco não impõe teto nenhum: as colunas são text sem CHECK
      // de comprimento (desenho declarado — o broker é o portão).
      expect(mvp).toContain("legal_name text NULL,");
      expect(mvp).toContain("admin_notes text NULL,");
      expect(mvp).not.toMatch(/char_length\([^)]*legal_name/);
      expect(mvp).not.toMatch(/char_length\([^)]*admin_notes/);

      // Slug: a política do cliente (teto 100 <= 120 do broker) e o
      // alfabeto kebab-case são subconjunto do isSafeSlug do broker e
      // idênticos à CHECK do banco.
      expect(policy).toContain("readonly maxLength = 100;");
      expect(broker).toContain("function isSafeSlug(value: string): boolean");
      expect(mvp).toContain(
        "communication_channels_slug_check CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')",
      );
    },
    180_000,
  );

  it(
    "rota exclusiva: grants vigentes são service_role apenas e o cliente não chama as RPCs direto",
    () => {
      const route = stripSqlLineComments(read(ROUTE_MIGRATION));
      const client = read(CLIENT_PATH);

      expect(route).toContain(
        "REVOKE ALL ON FUNCTION public.admin_approve_communication_channel(uuid, jsonb)",
      );
      expect(route).toContain(
        "REVOKE ALL ON FUNCTION public.admin_reject_communication_channel_request(uuid, text, uuid)",
      );
      expect(route).toContain(
        "GRANT EXECUTE ON FUNCTION public.admin_approve_communication_channel(uuid, jsonb)",
      );
      expect(route).toContain(
        "GRANT EXECUTE ON FUNCTION public.admin_reject_communication_channel_request(uuid, text, uuid)",
      );
      expect(route).toContain("TO service_role;");

      // Nenhum nome de RPC do contrato aparece no serviço do cliente:
      // a única rota é o broker.
      for (const rpc of ALL_FUNCTIONS) {
        expect(client, rpc).not.toContain(rpc);
      }
    },
    180_000,
  );
});
