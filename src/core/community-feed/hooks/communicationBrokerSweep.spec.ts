import { readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

// Onda 17 — varredura permanente de paridade de AÇÕES do broker
// communication-rpc (cliente x broker x banco), a superfície que a
// onda 16 declarou fora do escopo dela.
//
// A cadeia tem três fronteiras e o PostgREST/broker resolvem por nome
// em todas: (1) o cliente invoca a Edge Function "communication-rpc"
// com { action, params }; ação fora do ACTION_TO_RPC do broker vira
// 400 "Invalid action". (2) O broker chama a RPC com service_role
// passando nomes de argumentos; chave a mais/renomeada vira PGRST202
// (a classe que a lane de mobilidade provou real na onda 14b dela).
// (3) As RPCs leem chaves de um payload jsonb montado pelo broker a
// partir do payload do cliente; chave que um lado escreve e o outro
// não lê é morta em silêncio.
//
// Resultado da auditoria que originou a trava: paridade completa nas
// 4 ações e nas 5 funções (a 5ª, can_channel_publish_in_location, é
// chamada direta do mesmo serviço cliente e vive na mesma migration
// vigente). Duas divergências reais, tratadas nesta onda:
// - contact_email: o schema zod do cliente aceitava 255 caracteres e
//   o broker rejeita acima de 254 (o teto da RFC 5321) — um e-mail de
//   255 passava na validação do cliente e morria no broker com erro
//   genérico. Corrigido na raiz: zod agora usa 254, travado abaixo.
// - channel_id no updateDraftPublication: o broker aceita e repassa
//   a chave no payload, mas a função vigente nunca a lê (o canal da
//   publicação é imutável no update). Chave morta declarada, com
//   conjunto exato travado — igual às dívidas de payload da onda 16.

const BROKER_ACTIONS: Record<string, string> = {
  requestChannel: "request_communication_channel",
  createPublication: "create_communication_publication",
  updateDraftPublication: "update_communication_publication_draft",
  publishPublication: "publish_communication_publication",
};

const BROKER_RPC_FUNCTIONS = Object.values(BROKER_ACTIONS);
const DIRECT_RPC_FUNCTION = "can_channel_publish_in_location";
const ALL_FUNCTIONS = [...BROKER_RPC_FUNCTIONS, DIRECT_RPC_FUNCTION];

const BROKER_PATH = "supabase/functions/communication-rpc/index.ts";
const CLIENT_PATH =
  "src/core/communication-territorial/services/CommunicationTerritorialService.ts";
const TYPES_PATH = "src/core/communication-territorial/types.ts";
const CHANNEL_SCHEMA_PATH =
  "src/core/communication-territorial/domain/requestChannelSchema.ts";
const MVP_MIGRATION =
  "supabase/migrations/20260515090000_create_communication_territorial_mvp.sql";

// ---------------------------------------------------------------------------
// Linhagem: definições vigentes e assinaturas vivas (CREATE e DROP em ordem)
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

// Nos DROPs desta linhagem os argumentos vêm como tipos puros
// ("uuid"); se um dia vier "nome tipo", o tipo é o último token.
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

// Chaves de profundidade 1 de um literal de objeto, com consciência de
// strings/templates (máquina de estados da onda 16, estendida com a
// profundidade de parênteses/colchetes: vírgula dentro de chamada de
// função em um valor — ex.: cleanEnum(input.x, "x", SET, "portal") —
// não separa chaves; sem isso, argumentos da chamada viravam "chaves").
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

// Fatia de uma função/trecho: do marcador inicial até o marcador final.
function sliceBetween(text: string, startMarker: string, endMarker: string): string {
  const start = text.indexOf(startMarker);
  if (start < 0) throw new Error(`marcador não encontrado: ${startMarker}`);
  const end = text.indexOf(endMarker, start + startMarker.length);
  if (end < 0) throw new Error(`marcador final não encontrado: ${endMarker}`);
  return text.slice(start, end);
}

function quotedSet(block: string): string[] {
  // Aceita camelCase também: as ações do broker são camelCase
  // ("requestChannel"), os conjuntos de valor são snake_case.
  return [...block.matchAll(/"([A-Za-z_]+)"/g)].map((m) => m[1]).sort();
}

function sqlQuotedSet(block: string): string[] {
  return [...block.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort();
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

function typeUnionKeys(path: string, typeName: string): string[] {
  const text = read(path);
  const start = text.indexOf(`export type ${typeName} =`);
  if (start < 0) throw new Error(`tipo ${typeName} não encontrado`);
  const end = text.indexOf(";", start);
  return quotedSet(text.slice(start, end));
}

// Chaves que o broker lê de `input.<chave>` numa fatia do normalizador.
function brokerInputReads(slice: string): string[] {
  const keys = new Set<string>();
  for (const match of slice.matchAll(/\binput\.([a-z_]+)/g)) {
    keys.add(match[1]);
  }
  return [...keys].sort();
}

// Par (min, max) de um requireText(input.<campo>, "<campo>", min, max)
// do broker; null quando o campo não passa por requireText.
function brokerRequireTextBounds(
  broker: string,
  field: string,
): { min: number; max: number } | null {
  const pattern = new RegExp(
    `requireText\\(input\\.${field}, "${field}", (\\d+), ([\\d_]+)\\)`,
  );
  const match = pattern.exec(broker);
  if (!match) return null;
  return {
    min: Number(match[1]),
    max: Number(match[2].replace(/_/g, "")),
  };
}

// Bloco de um campo dentro do z.object do schema de canal.
function zodFieldBlock(schema: string, field: string): string {
  const start = schema.indexOf(`  ${field}:`);
  if (start < 0) throw new Error(`campo ${field} não encontrado no schema`);
  const rest = schema.slice(start + field.length + 3);
  const next = rest.search(/\n {2}[a-z_]+:/);
  return next < 0 ? rest : rest.slice(0, next);
}

function zodBound(block: string, kind: "min" | "max"): number | null {
  const match = new RegExp(`\\.${kind}\\((\\d+)`).exec(block);
  return match ? Number(match[1]) : null;
}

// ---------------------------------------------------------------------------
// Varredura
// ---------------------------------------------------------------------------

describe("varredura de ações do broker communication-rpc (onda 17)", () => {
  it(
    "cliente x broker: ações, união de tipos e nome da função em paridade exata",
    () => {
      const broker = read(BROKER_PATH);
      const client = read(CLIENT_PATH);

      // Mapa ação -> RPC declarado no broker.
      const mapBlock = sliceBetween(broker, "const ACTION_TO_RPC = {", "} as const;");
      const brokerMap: Record<string, string> = {};
      for (const match of mapBlock.matchAll(/(\w+):\s*"([a-z_]+)"/g)) {
        brokerMap[match[1]] = match[2];
      }
      expect(brokerMap).toEqual(BROKER_ACTIONS);

      // O broker despacha pelo mapa e rejeita ação fora dele.
      expect(broker).toContain("supabaseAdmin.rpc(ACTION_TO_RPC[safeAction], rpcParams)");
      expect(broker).toContain("!(action in ACTION_TO_RPC)");

      // A união de ações do cliente é exatamente o conjunto do broker.
      const unionStart = client.indexOf("type CommunicationRpcAction =");
      const unionEnd = client.indexOf(";", unionStart);
      const clientActions = quotedSet(client.slice(unionStart, unionEnd));
      expect(clientActions).toEqual(Object.keys(BROKER_ACTIONS).sort());

      // E o cliente de fato invoca as 4 ações, na função certa.
      const invoked = new Set<string>();
      for (const match of client.matchAll(
        /invokeCommunicationRpc\(\s*"([A-Za-z]+)"/g,
      )) {
        invoked.add(match[1]);
      }
      expect([...invoked].sort()).toEqual(Object.keys(BROKER_ACTIONS).sort());
      expect(client).toContain('COMMUNICATION_RPC_FUNCTION = "communication-rpc"');
    },
    180_000,
  );

  it(
    "cada função do contrato tem exatamente uma assinatura viva na linhagem (sem sobrecarga viva)",
    () => {
      const { liveSignatures, vigente } = loadLineage();
      for (const name of ALL_FUNCTIONS) {
        // publish_communication_publication teve a assinatura (uuid)
        // derrubada na migration que criou a (uuid, uuid): o DROP é
        // processado em ordem, então só 1 assinatura resta viva.
        expect(liveSignatures.get(name)?.size, name).toBe(1);
        expect(vigente.get(name), name).toBeDefined();
      }
    },
    180_000,
  );

  it(
    "broker x banco: os argumentos de cada ação são exatamente os parâmetros vigentes da RPC",
    () => {
      const { vigente } = loadLineage();
      const broker = read(BROKER_PATH);
      const normalize = sliceBetween(
        broker,
        "function normalizeRpcParams(",
        "\n}\n",
      );

      const expected: Record<string, string[]> = {
        requestChannel: ["payload"],
        createPublication: ["payload"],
        updateDraftPublication: ["payload", "publication_id"],
        publishPublication: ["actor_user_id", "publication_id"],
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
      }
    },
    180_000,
  );

  it(
    "payload de request_communication_channel: chaves do broker == chaves lidas pelo banco (igualdade)",
    () => {
      const { vigente } = loadLineage();
      const broker = read(BROKER_PATH);
      const builder = sliceBetween(
        broker,
        "function normalizeRequestChannelPayload(",
        "\n}\n",
      );
      const returnAt = builder.indexOf("return");
      const openBrace = builder.indexOf("{", returnAt);
      const { keys } = extractObjectKeys(builder, openBrace);
      const dbReads = payloadReads(
        vigente.get("request_communication_channel")!.body,
      );
      expect([...keys].sort()).toEqual(dbReads);
    },
    180_000,
  );

  it(
    "payload de create_communication_publication: chaves do broker == chaves lidas pelo banco (igualdade)",
    () => {
      const { vigente } = loadLineage();
      const broker = read(BROKER_PATH);
      const builder = sliceBetween(
        broker,
        "function normalizePublicationPayload(",
        "\n}\n",
      );
      const brokerKeys = new Set<string>(["actor_user_id"]);
      for (const match of builder.matchAll(/\bpayload\.([a-z_]+)\s*=/g)) {
        brokerKeys.add(match[1]);
      }
      const dbReads = payloadReads(
        vigente.get("create_communication_publication")!.body,
      );
      expect([...brokerKeys].sort()).toEqual(dbReads);
    },
    180_000,
  );

  it(
    "payload de update_communication_publication_draft: banco lê o conjunto do broker menos channel_id, a chave morta declarada",
    () => {
      const { vigente } = loadLineage();
      const broker = read(BROKER_PATH);
      const builder = sliceBetween(
        broker,
        "function normalizePublicationPayload(",
        "\n}\n",
      );
      const brokerKeys = new Set<string>(["actor_user_id"]);
      for (const match of builder.matchAll(/\bpayload\.([a-z_]+)\s*=/g)) {
        brokerKeys.add(match[1]);
      }
      const dbReads = payloadReads(
        vigente.get("update_communication_publication_draft")!.body,
      );
      // Dívida declarada: o builder (compartilhado com o create) repassa
      // channel_id quando o cliente o envia, mas a função de update
      // nunca lê a chave — o canal da publicação é imutável no update
      // (ela usa v_publication.channel_id). Se o banco passar a ler ou
      // o broker parar de repassar, esta lista muda junto.
      const dead = [...brokerKeys].filter((key) => !dbReads.includes(key)).sort();
      expect(dead).toEqual(["channel_id"]);
      for (const key of dbReads) {
        expect(brokerKeys.has(key), `banco lê ${key} e o broker não envia`).toBe(
          true,
        );
      }
    },
    180_000,
  );

  it(
    "cliente x broker: payloads de entrada do requestChannel e do createPublication em igualdade",
    () => {
      const broker = read(BROKER_PATH);
      const schema = read(CHANNEL_SCHEMA_PATH);

      // requestChannel: chaves do z.object == chaves lidas do input.
      const objectAt = schema.indexOf("z.object({");
      const openBrace = schema.indexOf("{", objectAt);
      const { keys: zodKeys } = extractObjectKeys(schema, openBrace);
      const channelBuilder = sliceBetween(
        broker,
        "function normalizeRequestChannelPayload(",
        "\n}\n",
      );
      expect([...zodKeys].sort()).toEqual(brokerInputReads(channelBuilder));

      // createPublication: chaves da interface == chaves lidas do input.
      const publicationBuilder = sliceBetween(
        broker,
        "function normalizePublicationPayload(",
        "\n}\n",
      );
      expect(interfaceKeys(TYPES_PATH, "CreateCommunicationPublicationInput")).toEqual(
        brokerInputReads(publicationBuilder),
      );
    },
    180_000,
  );

  it(
    "cliente x broker: updateDraft e publish usam publicationId; payload do update é subconjunto do builder",
    () => {
      const broker = read(BROKER_PATH);
      const client = read(CLIENT_PATH);

      // O broker aceita publicationId (e o alias publication_id).
      expect(broker).toContain(
        "params.publicationId ?? params.publication_id",
      );
      // O cliente envia publicationId nas duas ações.
      expect(client).toContain(
        'invokeCommunicationRpc("publishPublication", { publicationId })',
      );
      expect(client).toContain("publicationId: publication_id,");

      // Payload do update (tipo inline do método, sem publication_id):
      // subconjunto das chaves que o builder lê — o cliente não oferece
      // channel_id, coerente com a chave morta do lado do banco.
      const methodBlock = sliceBetween(
        client,
        "static async updateDraftPublication(input: {",
        "  }): Promise",
      );
      const methodKeys = new Set<string>();
      for (const match of methodBlock.matchAll(/^\s*([a-z_]+)\??:/gm)) {
        methodKeys.add(match[1]);
      }
      methodKeys.delete("publication_id");
      const publicationBuilder = sliceBetween(
        broker,
        "function normalizePublicationPayload(",
        "\n}\n",
      );
      const builderReads = new Set(brokerInputReads(publicationBuilder));
      for (const key of methodKeys) {
        expect(builderReads.has(key), `broker não lê ${key}`).toBe(true);
      }
      expect(builderReads.has("channel_id")).toBe(true);
      expect(methodKeys.has("channel_id")).toBe(false);
    },
    180_000,
  );

  it(
    "RPC direta can_channel_publish_in_location: argumentos do cliente == parâmetros vigentes",
    () => {
      const { vigente } = loadLineage();
      const client = read(CLIENT_PATH);
      const callAt = client.indexOf('callLooseRpc("can_channel_publish_in_location"');
      expect(callAt).toBeGreaterThanOrEqual(0);
      const openBrace = client.indexOf("{", callAt);
      const { keys } = extractObjectKeys(client, openBrace);
      const def = vigente.get(DIRECT_RPC_FUNCTION)!;
      expect([...keys].sort()).toEqual(
        def.params.map((param) => param.name).sort(),
      );
    },
    180_000,
  );

  it(
    "conjuntos de valor: channel_kind, publication_type e content_format idênticos em cliente, broker e banco",
    () => {
      const { vigente } = loadLineage();
      const broker = read(BROKER_PATH);
      const schema = read(CHANNEL_SCHEMA_PATH);
      const mvp = stripSqlLineComments(read(MVP_MIGRATION));

      // channel_kind: broker x zod x tipo do cliente x CHECK do banco.
      const brokerKinds = quotedSet(
        sliceBetween(broker, "const CHANNEL_KINDS = new Set([", "]);"),
      );
      const zodKinds = quotedSet(
        sliceBetween(schema, "const CHANNEL_KIND_VALUES = [", "] as const;"),
      );
      const typeKinds = typeUnionKeys(TYPES_PATH, "ChannelKind");
      const checkKinds = sqlQuotedSet(
        sliceBetween(
          mvp,
          "communication_channel_requests_kind_check CHECK (channel_kind IN (",
          "))",
        ),
      );
      expect(brokerKinds).toEqual(zodKinds);
      expect(brokerKinds).toEqual(typeKinds);
      expect(brokerKinds).toEqual(checkKinds);

      // publication_type: broker x tipo do cliente x CHECK x função.
      const brokerTypes = quotedSet(
        sliceBetween(broker, "const PUBLICATION_TYPES = new Set([", "]);"),
      );
      const typeTypes = typeUnionKeys(TYPES_PATH, "PublicationType");
      const checkTypes = sqlQuotedSet(
        sliceBetween(
          mvp,
          "communication_publications_type_check CHECK (publication_type IN (",
          "))",
        ),
      );
      const createBody = vigente.get("create_communication_publication")!.body;
      const fnTypes = sqlQuotedSet(
        sliceBetween(createBody, "v_publication_type NOT IN (", ")"),
      );
      expect(brokerTypes).toEqual(typeTypes);
      expect(brokerTypes).toEqual(checkTypes);
      expect(brokerTypes).toEqual(fnTypes);

      // content_format: broker x tipo do cliente x funções create/update.
      const brokerFormats = quotedSet(
        sliceBetween(broker, "const CONTENT_FORMATS = new Set([", "]);"),
      );
      const typeFormats = typeUnionKeys(TYPES_PATH, "CommunicationContentFormat");
      const createFormats = sqlQuotedSet(
        sliceBetween(createBody, "v_content_format NOT IN (", ")"),
      );
      const updateBody = vigente.get(
        "update_communication_publication_draft",
      )!.body;
      const updateFormats = sqlQuotedSet(
        sliceBetween(updateBody, "v_next_content_format NOT IN (", ")"),
      );
      expect(brokerFormats).toEqual(typeFormats);
      expect(brokerFormats).toEqual(createFormats);
      expect(brokerFormats).toEqual(updateFormats);
    },
    180_000,
  );

  it(
    "comprimentos: broker x zod x CHECKs do banco (incl. contact_email 254 nos dois lados)",
    () => {
      const broker = read(BROKER_PATH);
      const schema = read(CHANNEL_SCHEMA_PATH);
      const mvp = stripSqlLineComments(read(MVP_MIGRATION));

      // Campos com portão nos três lados (canal).
      for (const field of ["public_name", "description"] as const) {
        const bounds = brokerRequireTextBounds(broker, field)!;
        const block = zodFieldBlock(schema, field);
        expect(zodBound(block, "min"), field).toBe(bounds.min);
        expect(zodBound(block, "max"), field).toBe(bounds.max);
      }
      // public_name/description também têm piso no banco (sem teto).
      expect(mvp).toContain(
        "communication_channel_requests_public_name_check CHECK (char_length(trim(public_name)) >= 3)",
      );
      expect(mvp).toContain(
        "communication_channel_requests_description_check CHECK (char_length(trim(description)) >= 20)",
      );

      // contact_email: o teto é o do broker (254, RFC 5321); o schema
      // do cliente foi alinhado de 255 para 254 nesta onda — e-mail de
      // 255 caracteres passava no cliente e morria no broker.
      const emailBounds = brokerRequireTextBounds(broker, "contact_email")!;
      expect(emailBounds.max).toBe(254);
      expect(zodBound(zodFieldBlock(schema, "contact_email"), "max")).toBe(254);

      // Publicação: o broker é o único portão de teto; os pisos dele
      // são os pisos das CHECKs do banco.
      const titleBounds = brokerRequireTextBounds(broker, "title")!;
      const bodyBounds = brokerRequireTextBounds(broker, "body")!;
      expect(titleBounds.min).toBe(5);
      expect(bodyBounds.min).toBe(20);
      expect(mvp).toContain(
        "communication_publications_title_check CHECK (char_length(trim(title)) >= 5)",
      );
      expect(mvp).toContain(
        "communication_publications_body_check CHECK (char_length(trim(body)) >= 20)",
      );
    },
    180_000,
  );
});
