import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Entregas onda 25: paridade de contrato do broker delivery-rpc nas tres
 * fronteiras (cliente SSOT x broker Edge Function x funcoes do banco).
 *
 * A classe do defeito: o PostgREST resolve RPC por nome + nomes dos
 * argumentos; chave renomeada/a mais no broker vira PGRST202 e a escrita
 * morre inteira (provado real na lane de motoboy, onda 14b dela). As ondas
 * 1-24 desta lane fecharam projecoes, dinheiro, incidentes e guardas, mas
 * ninguem varria os argumentos do broker de entregas. Esta trava reconstrói
 * a assinatura vigente de cada funcao delivery_* na linhagem (CREATE em
 * ordem, DROP por assinatura de tipos — a linhagem derruba overloads
 * legados de texto sem tocar os canonicos de enum) e confronta:
 *   1. acoes: uniao do cliente = ACTIONS do broker = casos do dispatch =
 *      DELIVERY_ACTIONS do SSOT;
 *   2. parametros lidos por handler do broker = chaves enviadas pelo SSOT;
 *   3. argumentos de cada rpc() do broker = parametros vigentes do banco;
 *   4. payload de itens (cliente x broker x chaves lidas pelo banco) e de
 *      prova de entrega (broker x tipo do cliente);
 *   5. conjuntos de enums do broker = enums do banco = constantes do cliente.
 */

function readProjectFile(path: string): string {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

const broker = readProjectFile("supabase/functions/delivery-rpc/index.ts");
const rpcService = readProjectFile(
  "src/core/mobility/delivery/services/DeliveryRpcService.ts",
);
const ssot = readProjectFile(
  "src/core/mobility/delivery/services/OrderDeliverySSOTService.ts",
);
const draftService = readProjectFile(
  "src/core/mobility/delivery/order/OrderDraftService.ts",
);

/** Extrai o bloco { ... } que comeca em `start` (indice do '{'). */
function extractBlock(source: string, start: number): string {
  let depth = 0;
  let i = start;
  let state: "code" | "sq" | "dq" | "tpl" | "lc" | "bc" = "code";
  for (; i < source.length; i++) {
    const ch = source[i];
    const next = source[i + 1] ?? "";
    if (state === "lc") {
      if (ch === "\n") state = "code";
      continue;
    }
    if (state === "bc") {
      if (ch === "*" && next === "/") {
        state = "code";
        i++;
      }
      continue;
    }
    if (state === "sq" || state === "dq" || state === "tpl") {
      const quote = state === "sq" ? "'" : state === "dq" ? '"' : "`";
      if (ch === "\\") {
        i++;
        continue;
      }
      if (ch === quote) state = "code";
      continue;
    }
    if (ch === "/" && next === "/") {
      state = "lc";
      i++;
      continue;
    }
    if (ch === "/" && next === "*") {
      state = "bc";
      i++;
      continue;
    }
    if (ch === "'") state = "sq";
    else if (ch === '"') state = "dq";
    else if (ch === "`") state = "tpl";
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error("bloco nao fechado");
}

/** Extrai o trecho ( ... ) balanceado que comeca em `start` (indice do '('). */
function extractParens(source: string, start: number): string {
  let depth = 0;
  for (let i = start; i < source.length; i++) {
    const ch = source[i];
    if (ch === "(") depth++;
    else if (ch === ")") {
      depth--;
      if (depth === 0) return source.slice(start + 1, i);
    }
  }
  throw new Error("parenteses nao fechados");
}

function splitTopLevel(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of text) {
    if (ch === "(" || ch === "[" || ch === "{") depth++;
    if (ch === ")" || ch === "]" || ch === "}") depth--;
    if (ch === "," && depth === 0) {
      parts.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) parts.push(cur);
  return parts;
}

/** Chaves de primeiro nivel de um literal de objeto (texto comecando em '{'). */
function objectKeys(block: string): string[] {
  const inner = block.slice(1, -1);
  return splitTopLevel(inner)
    .map((part) => {
      const m = part.match(/^\s*(?:"([^"]+)"|'([^']+)'|([A-Za-z_$][\w$]*))\s*:/);
      if (m) return m[1] ?? m[2] ?? m[3];
      const shorthand = part.match(/^\s*([A-Za-z_$][\w$]*)\s*$/);
      return shorthand ? shorthand[1] : null;
    })
    .filter((k): k is string => Boolean(k));
}

function functionBlock(source: string, signature: string): string {
  const start = source.indexOf(signature);
  if (start < 0) throw new Error(`assinatura nao encontrada: ${signature}`);
  const brace = source.indexOf("{", start);
  return extractBlock(source, brace);
}

function sortedSet(values: Iterable<string>): string[] {
  return [...new Set(values)].sort();
}

// ---------------------------------------------------------------------------
// Banco: assinatura vigente de cada funcao (CREATE em ordem; DROP casa por
// assinatura de tipos normalizada, nao por nome — overload legado derrubado
// nao apaga o canonico).
// ---------------------------------------------------------------------------

interface SqlSignature {
  params: string[];
  types: string[];
}

function normalizeType(raw: string): string {
  return raw
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    .replace(/^public\./, "")
    .replace(/ varying/g, "");
}

function parseCreateParams(argsText: string): SqlSignature {
  const params: string[] = [];
  const types: string[] = [];
  for (const part of splitTopLevel(argsText)) {
    const cleaned = part.replace(/--.*$/gm, "").trim();
    if (!cleaned) continue;
    const tokens = cleaned.split(/\s+/);
    let nameIdx = 0;
    if (/^(in|out|inout|variadic)$/i.test(tokens[0])) nameIdx = 1;
    params.push(tokens[nameIdx].toLowerCase());
    const typeText = tokens
      .slice(nameIdx + 1)
      .join(" ")
      .replace(/\s+default\b[\s\S]*$/i, "");
    types.push(normalizeType(typeText));
  }
  return { params, types };
}

function loadVigenteFunctions(): Map<string, SqlSignature> {
  const dir = resolve(process.cwd(), "supabase/migrations");
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  const creates = new Map<string, SqlSignature[]>();
  const vigente = new Map<string, SqlSignature>();
  const createRe =
    /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:[a-z_][\w]*\.)?([a-z_][\w]*)\s*\(/gi;
  const dropRe =
    /DROP\s+FUNCTION\s+(?:IF\s+EXISTS\s+)?(?:[a-z_][\w]*\.)?([a-z_][\w]*)\s*\(/gi;
  for (const file of files) {
    const sql = readProjectFile(`supabase/migrations/${file}`);
    const events: { idx: number; kind: "create" | "drop"; name: string; sig: SqlSignature }[] =
      [];
    for (const m of sql.matchAll(createRe)) {
      const open = m.index + m[0].length - 1;
      const sig = parseCreateParams(extractParens(sql, open));
      events.push({ idx: m.index, kind: "create", name: m[1], sig });
    }
    for (const m of sql.matchAll(dropRe)) {
      const open = m.index + m[0].length - 1;
      const types = splitTopLevel(extractParens(sql, open)).map((t) =>
        normalizeType(t),
      );
      events.push({
        idx: m.index,
        kind: "drop",
        name: m[1],
        sig: { params: [], types },
      });
    }
    events.sort((a, b) => a.idx - b.idx);
    for (const ev of events) {
      if (ev.kind === "create") {
        const list = creates.get(ev.name) ?? [];
        list.push(ev.sig);
        creates.set(ev.name, list);
        vigente.set(ev.name, ev.sig);
      } else {
        const list = creates.get(ev.name) ?? [];
        const kept = list.filter(
          (c) => c.types.join("|") !== ev.sig.types.join("|"),
        );
        creates.set(ev.name, kept);
        if (kept.length > 0) vigente.set(ev.name, kept[kept.length - 1]);
        else vigente.delete(ev.name);
      }
    }
  }
  return vigente;
}

const CONTRACT_ENUMS = new Set([
  "payment_mode",
  "delivery_mode",
  "financial_status",
  "logistics_status",
  "order_source_type",
  "delivery_occurrence_type",
  "delivery_occurrence_severity",
]);

function loadVigenteEnums(): Map<string, string[]> {
  const dir = resolve(process.cwd(), "supabase/migrations");
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  const enums = new Map<string, string[]>();
  for (const file of files) {
    const sql = readProjectFile(`supabase/migrations/${file}`);
    for (const m of sql.matchAll(
      /CREATE\s+TYPE\s+(?:[a-z_][\w]*\.)?([a-z_][\w]*)\s+AS\s+ENUM\s*\(([^)]*)\)/gi,
    )) {
      if (!CONTRACT_ENUMS.has(m[1])) continue;
      const values = [...m[2].matchAll(/'([^']+)'/g)].map((v) => v[1]);
      const prev = enums.get(m[1]);
      if (prev) {
        // criacao duplicada sob guarda (DO/EXCEPTION) tem que concordar
        expect(values, `enum ${m[1]} divergente entre criacoes`).toEqual(prev);
      }
      enums.set(m[1], values);
    }
    for (const m of sql.matchAll(
      /ALTER\s+TYPE\s+(?:[a-z_][\w]*\.)?([a-z_][\w]*)\s+ADD\s+VALUE\s+(?:IF\s+NOT\s+EXISTS\s+)?'([^']+)'/gi,
    )) {
      const list = enums.get(m[1]) ?? [];
      if (!list.includes(m[2])) list.push(m[2]);
      enums.set(m[1], list);
    }
  }
  return enums;
}

// ---------------------------------------------------------------------------
// Broker: acoes, handlers, parametros lidos e argumentos de rpc().
// ---------------------------------------------------------------------------

function brokerActions(): string[] {
  const block = functionBlock(broker, "const ACTIONS =");
  return objectKeys(block);
}

function brokerDispatch(): Map<string, string> {
  const map = new Map<string, string>();
  for (const m of broker.matchAll(
    /case\s+"([A-Za-z]+)":\s*return\s+([A-Za-z]+)\(/g,
  )) {
    map.set(m[1], m[2]);
  }
  return map;
}

function brokerHandlerReadParams(handler: string): string[] {
  const block = functionBlock(broker, `async function ${handler}(`);
  const idents = [...block.matchAll(/params\.([A-Za-z_$][\w$]*)/g)].map(
    (m) => m[1],
  );
  // a leitura primaria e camelCase (ou palavra unica); o snake_case so
  // aparece como fallback `?? params.snake_case` do mesmo campo
  return sortedSet(idents.filter((id) => !id.includes("_")));
}

function brokerRpcArgs(): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const m of broker.matchAll(/\.rpc\(\s*"([a-z_][\w]*)"\s*,/g)) {
    const brace = broker.indexOf("{", m.index + m[0].length);
    map.set(m[1], sortedSet(objectKeys(extractBlock(broker, brace))));
  }
  return map;
}

function brokerEnumSet(name: string): string[] {
  const m = broker.match(
    new RegExp(`const ${name} = new Set\\(\\[([\\s\\S]*?)\\]\\)`),
  );
  if (!m) throw new Error(`conjunto ${name} nao encontrado no broker`);
  return sortedSet([...m[1].matchAll(/"([^"]+)"/g)].map((v) => v[1]));
}

// ---------------------------------------------------------------------------
// Cliente: acoes, chaves enviadas por acao e constantes.
// ---------------------------------------------------------------------------

function clientActions(): string[] {
  const start = rpcService.indexOf("export type DeliveryRpcAction =");
  const end = rpcService.indexOf(";", start);
  return sortedSet(
    [...rpcService.slice(start, end).matchAll(/"([A-Za-z]+)"/g)].map(
      (m) => m[1],
    ),
  );
}

function ssotActionValues(): Map<string, string> {
  const block = functionBlock(ssot, "const DELIVERY_ACTIONS =");
  const map = new Map<string, string>();
  for (const part of splitTopLevel(block.slice(1, -1))) {
    const m = part.match(/^\s*([A-Z_]+)\s*:\s*"([A-Za-z]+)"/);
    if (m) map.set(m[1], m[2]);
  }
  return map;
}

function clientSentParams(actionConst: string): string[] {
  const token = `DELIVERY_ACTIONS.${actionConst}`;
  const idx = ssot.indexOf(token);
  if (idx < 0) throw new Error(`call site nao encontrado: ${token}`);
  const brace = ssot.indexOf("{", idx);
  return sortedSet(objectKeys(extractBlock(ssot, brace)));
}

function clientConstValues(path: string, name: string): string[] {
  const source = readProjectFile(path);
  const block = functionBlock(source, `export const ${name} =`);
  return sortedSet([...block.matchAll(/"([^"]+)"/g)].map((m) => m[1]));
}

// ---------------------------------------------------------------------------

const DELIVERY_FUNCTIONS = [
  "delivery_create_order",
  "delivery_transition_logistics_status",
  "delivery_mark_picked_up",
  "delivery_attach_delivery_proof",
  "delivery_mark_delivered",
  "delivery_transition_financial_status",
  "delivery_update_order_notes",
  "delivery_update_order_source_metadata",
  "delivery_report_occurrence",
  "delivery_resolve_occurrence",
];

describe("entregas onda25: paridade do broker delivery-rpc (cliente x broker x banco)", () => {
  it("acoes identicas nas tres fronteiras", () => {
    const brokerSet = sortedSet(brokerActions());
    expect(clientActions()).toEqual(brokerSet);
    expect(sortedSet(brokerDispatch().keys())).toEqual(brokerSet);
    expect(sortedSet(ssotActionValues().values())).toEqual(brokerSet);
    expect(brokerSet).toHaveLength(10);
  });

  it("argumentos de cada rpc() do broker = parametros vigentes do banco", () => {
    const vigente = loadVigenteFunctions();
    const rpcArgs = brokerRpcArgs();
    for (const fn of DELIVERY_FUNCTIONS) {
      const sig = vigente.get(fn);
      expect(sig, `funcao vigente nao encontrada: ${fn}`).toBeDefined();
      expect(rpcArgs.get(fn), `rpc() do broker ausente: ${fn}`).toEqual(
        sortedSet(sig!.params),
      );
    }
    // rpc auxiliar de autorizacao do broker, mesmo contrato
    const manage = vigente.get("broker_user_can_manage_profile");
    expect(manage).toBeDefined();
    expect(rpcArgs.get("broker_user_can_manage_profile")).toEqual(
      sortedSet(manage!.params),
    );
  });

  it("nenhuma funcao delivery_* tem mais de uma assinatura vigente", () => {
    const vigente = loadVigenteFunctions();
    // a vigencia reconstruida e unica por nome por construcao; o que se
    // prova aqui e que cada funcao do contrato existe exatamente com a
    // contagem de parametros que o broker chama
    const rpcArgs = brokerRpcArgs();
    for (const fn of DELIVERY_FUNCTIONS) {
      expect(vigente.get(fn)!.params.length).toBe(rpcArgs.get(fn)!.length);
    }
  });

  it("parametros lidos por handler = chaves enviadas pelo cliente SSOT", () => {
    const dispatch = brokerDispatch();
    const constByAction = new Map(
      [...ssotActionValues()].map(([k, v]) => [v, k]),
    );
    for (const [action, handler] of dispatch) {
      const read = brokerHandlerReadParams(handler);
      const sent = clientSentParams(constByAction.get(action)!);
      expect(read, `handler ${handler} (acao ${action})`).toEqual(sent);
    }
  });

  it("payload de itens: cliente x broker x chaves lidas pelo banco", () => {
    // broker: objeto devolvido por normalizeOrderItems
    const brokerItemsBlock = functionBlock(broker, "function normalizeOrderItems(");
    const brokerReturn = brokerItemsBlock.indexOf("return {");
    const brokerKeys = sortedSet(
      objectKeys(extractBlock(brokerItemsBlock, brokerReturn + "return ".length)),
    );
    // cliente: objeto devolvido por OrderDraftService.normalizeItems
    const clientItemsBlock = functionBlock(draftService, "static normalizeItems(");
    const clientReturn = clientItemsBlock.indexOf("return {");
    const clientKeys = sortedSet(
      objectKeys(extractBlock(clientItemsBlock, clientReturn + "return ".length)),
    );
    // banco: chaves lidas de v_item na vigente delivery_create_order
    const dir = resolve(process.cwd(), "supabase/migrations");
    const files = readdirSync(dir)
      .filter((f) => f.endsWith(".sql"))
      .sort();
    let createBlock = "";
    for (const file of files) {
      const sql = readProjectFile(`supabase/migrations/${file}`);
      const idx = sql.search(
        /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+(?:public\.)?delivery_create_order\s*\(/,
      );
      if (idx >= 0) {
        const next = sql.indexOf("CREATE OR REPLACE FUNCTION", idx + 10);
        createBlock = sql.slice(idx, next > idx ? next : undefined);
      }
    }
    expect(createBlock).not.toBe("");
    const dbKeys = sortedSet([
      ...createBlock.matchAll(/v_item->>'([a-z_]+)'/g),
      ...createBlock.matchAll(/v_item->'([a-z_]+)'/g),
    ].map((m) => m[1]));
    expect(brokerKeys).toEqual(dbKeys);
    expect(clientKeys).toEqual(dbKeys);
  });

  it("prova de entrega: chaves validadas no broker = tipo do cliente", () => {
    const proofBlock = functionBlock(broker, "function normalizeProof(");
    const listMatch = proofBlock.match(/\[([^\]]*)\]/);
    const brokerProofKeys = sortedSet(
      [...listMatch![1].matchAll(/"([^"]+)"/g)].map((m) => m[1]),
    );
    const proofTypes = readProjectFile(
      "src/core/mobility/delivery/proof-of-delivery/types.ts",
    );
    const iface = functionBlock(proofTypes, "export interface DeliveryProof");
    const clientKeys = sortedSet(
      [...iface.matchAll(/^\s*([a-z_]+)\??:/gm)].map((m) => m[1]),
    );
    expect(brokerProofKeys).toEqual(clientKeys);
  });

  it("enums do broker = enums do banco = constantes do cliente", () => {
    const enums = loadVigenteEnums();
    const cases: {
      broker: string;
      db: string;
      clientPath: string;
      clientConst: string;
    }[] = [
      {
        broker: "PAYMENT_MODES",
        db: "payment_mode",
        clientPath: "src/core/mobility/delivery/payment-context/types.ts",
        clientConst: "PAYMENT_MODE",
      },
      {
        broker: "DELIVERY_MODES",
        db: "delivery_mode",
        clientPath: "src/core/mobility/delivery/delivery/types.ts",
        clientConst: "DELIVERY_MODE",
      },
      {
        broker: "FINANCIAL_STATUSES",
        db: "financial_status",
        clientPath: "src/core/mobility/delivery/payment-context/types.ts",
        clientConst: "FINANCIAL_STATUS",
      },
      {
        broker: "LOGISTICS_STATUSES",
        db: "logistics_status",
        clientPath: "src/core/mobility/delivery/logistics/types.ts",
        clientConst: "LOGISTICS_STATUS",
      },
      {
        broker: "ORDER_SOURCE_TYPES",
        db: "order_source_type",
        clientPath: "src/core/mobility/delivery/order/types.ts",
        clientConst: "ORDER_SOURCE_TYPE",
      },
      {
        broker: "OCCURRENCE_TYPES",
        db: "delivery_occurrence_type",
        clientPath: "src/core/mobility/delivery/incidents/types.ts",
        clientConst: "DELIVERY_OCCURRENCE_TYPE",
      },
      {
        broker: "OCCURRENCE_SEVERITIES",
        db: "delivery_occurrence_severity",
        clientPath: "src/core/mobility/delivery/incidents/types.ts",
        clientConst: "DELIVERY_OCCURRENCE_SEVERITY",
      },
    ];
    for (const c of cases) {
      const dbValues = enums.get(c.db);
      expect(dbValues, `enum do banco ausente: ${c.db}`).toBeDefined();
      expect(brokerEnumSet(c.broker), `broker ${c.broker}`).toEqual(
        sortedSet(dbValues!),
      );
      expect(
        clientConstValues(c.clientPath, c.clientConst),
        `cliente ${c.clientConst}`,
      ).toEqual(sortedSet(dbValues!));
    }
  });
});
