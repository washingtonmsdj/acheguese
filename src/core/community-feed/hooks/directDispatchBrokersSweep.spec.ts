import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

// Onda 20 — varredura permanente de argumentos dos brokers de DESPACHO
// DIRETO vizinhos das superfícies da comunidade: territorial-group-admin-rpc
// (2 ações), profile-rpc (16 ações) e session-rpc (4 ações). Diferente
// dos brokers das ondas 17–19, estes NÃO têm ACTION_TO_RPC: cada handler
// chama a sua RPC pelo nome, com o objeto de argumentos montado à mão —
// a mesma classe de desencontro (PGRST202, provada real pela lane de
// mobilidade na onda 14b dela) pode nascer em cada handler.
//
// A cadeia tem as mesmas três fronteiras das ondas 16–19: (1) o cliente
// invoca a Edge Function com { action, params } e ação fora do ACTIONS
// vira 400; (2) o broker chama a RPC com service_role passando nomes de
// argumentos — chave a mais/renomeada vira PGRST202; (3) o broker lê
// chaves de `params.<chave>` do cliente — chave que um lado escreve e o
// outro não lê é morta em silêncio.
//
// Resultado da auditoria que originou a trava: paridade completa de
// argumentos broker x banco nas 20 funções do contrato (cada uma com
// exatamente 1 assinatura viva na linhagem) e paridade cliente x broker
// em profile-rpc e session-rpc. Divergências declaradas, travadas com
// conjunto exato (não são desencontro de argumentos):
// - aliases legados aceitos pelo broker e NUNCA enviados pelo cliente:
//   profile-rpc lê `p_profile_id`/`p_new_handle`/`p_new_owner_user_id`/
//   `p_email`/`p_role` como fallback de 4 handlers e session-rpc lê
//   `profile_id`/`except_current` como fallback de 2 handlers — os
//   clientes só enviam as formas camelCase;
// - territorial-group-admin-rpc NÃO tem cliente no app: nenhum arquivo
//   de src/ invoca a função (a trava varre o src inteiro). O broker é
//   admin-only (requireAdmin + MFA) e as 2 RPCs G43 estão na linhagem
//   com grants só a service_role na própria migration; ligar uma tela
//   admin a ele é decisão de produto, não defeito de argumentos;
// - profile_rpc_get_business_operation é a única função do contrato
//   ausente do types.generated.ts (nasceu depois da última geração);
//   sem efeito em runtime, conjunto travado como dívida de frescor;
// - session-rpc NÃO chama `check_user_mfa_required` embora a migration
//   de roteamento a tenha roteado pra service_role: a ação
//   checkMfaRequired resolve pela política compartilhada
//   (_shared/mfaPolicy.ts), que chama `get_user_roles` com {_user_id}
//   (paridade travada aqui) e lê `user_mfa_status` direto. A RPC
//   roteada sem chamador fica declarada, não inventada como uso.

const TERRITORIAL_ACTIONS: Record<string, string> = {
  saveGroup: "territorial_admin_save_group",
  setStatus: "territorial_admin_set_group_status",
};

const SESSION_ACTIONS: Record<string, string | null> = {
  getActiveProfile: "get_active_profile",
  switchActiveProfile: "switch_active_profile",
  checkMfaRequired: null,
  revokeAllSessions: null,
};

const PROFILE_ACTIONS: Record<string, string> = {
  createPersonal: "profile_rpc_create_personal",
  createBusiness: "profile_rpc_create_business",
  updateBusiness: "profile_rpc_update_business",
  getBusinessOperation: "profile_rpc_get_business_operation",
  deactivateBusiness: "profile_rpc_deactivate_business",
  createProfessional: "profile_rpc_create_professional",
  updateProfessionalData: "profile_rpc_update_professional_data",
  deactivateProfessional: "profile_rpc_deactivate_professional",
  updateOwnedProfile: "profile_rpc_update_owned_profile",
  clearExpiredSuspension: "profile_rpc_clear_expired_suspension",
  updateHandle: "profile_rpc_update_profile_handle",
  deleteProfile: "profile_rpc_delete_profile",
  transferOwnership: "profile_rpc_transfer_profile_ownership",
  inviteMemberByEmail: "profile_rpc_invite_profile_member_by_email",
  getAccessibleProfiles: "profile_rpc_get_accessible_profiles",
  getVisibleContact: "profile_rpc_get_visible_contact",
};

const TERRITORIAL_BROKER_PATH =
  "supabase/functions/territorial-group-admin-rpc/index.ts";
const SESSION_BROKER_PATH = "supabase/functions/session-rpc/index.ts";
const PROFILE_BROKER_PATH = "supabase/functions/profile-rpc/index.ts";
const MFA_POLICY_PATH = "supabase/functions/_shared/mfaPolicy.ts";
const SESSION_CLIENT_PATH = "src/core/session/services/SessionRpcService.ts";
const PROFILE_CLIENT_PATH = "src/core/profiles/services/ProfileRpcService.ts";
const TYPES_GENERATED_PATH = "src/integrations/supabase/types.generated.ts";
const TERRITORIAL_G43_MIGRATION =
  "supabase/migrations/20260919003900_create_territorial_group_admin_commands_g43.sql";
const SESSION_ROUTE_MIGRATION =
  "supabase/migrations/20260707201023_route_session_profile_rpcs_through_edge_function.sql";

// Arquivo vigente (última definição) esperado de cada função.
const VIGENTE_FILE: Record<string, string> = {
  territorial_admin_save_group:
    "20260919003900_create_territorial_group_admin_commands_g43.sql",
  territorial_admin_set_group_status:
    "20260919003900_create_territorial_group_admin_commands_g43.sql",
  get_active_profile: "20260703212954_persist_active_profile_selection.sql",
  switch_active_profile: "20260703212954_persist_active_profile_selection.sql",
  get_user_roles: "20260829202444_repair_get_user_roles_validity.sql",
  check_user_mfa_required: "20260418130000_enforce_mfa_for_admins.sql",
  profile_rpc_create_personal:
    "20260910064706_domain_owned_profile_creation_g36.sql",
  profile_rpc_create_business:
    "20261113080000_business_transactional_address_idempotency.sql",
  profile_rpc_update_business:
    "20261113080000_business_transactional_address_idempotency.sql",
  profile_rpc_get_business_operation:
    "20261113080000_business_transactional_address_idempotency.sql",
  profile_rpc_deactivate_business:
    "20260909232757_broker_owned_business_lifecycle_g36.sql",
  profile_rpc_create_professional:
    "20260920101850_block_professional_legacy_coverage_writes_g37.sql",
  profile_rpc_update_professional_data:
    "20260920101850_block_professional_legacy_coverage_writes_g37.sql",
  profile_rpc_deactivate_professional:
    "20260909222928_server_own_professional_data_mutations_g35.sql",
  profile_rpc_update_owned_profile:
    "20260909230042_broker_owned_profile_self_service_g36.sql",
  profile_rpc_clear_expired_suspension:
    "20260909230042_broker_owned_profile_self_service_g36.sql",
  profile_rpc_update_profile_handle:
    "20260707232826_route_profile_mutation_rpcs_through_edge_function.sql",
  profile_rpc_delete_profile:
    "20260707232826_route_profile_mutation_rpcs_through_edge_function.sql",
  profile_rpc_transfer_profile_ownership:
    "20260707232826_route_profile_mutation_rpcs_through_edge_function.sql",
  profile_rpc_invite_profile_member_by_email:
    "20260707232826_route_profile_mutation_rpcs_through_edge_function.sql",
  profile_rpc_get_accessible_profiles:
    "20260718110000_tighten_profile_private_broker_scope.sql",
  profile_rpc_get_visible_contact:
    "20260718100000_harden_profile_pii_read_boundaries.sql",
};

// ---------------------------------------------------------------------------
// Linhagem: definições vigentes e assinaturas vivas (CREATE e DROP em ordem)
// (extratores herdados das ondas 16–19, sem mudança de semântica)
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

// Chaves do mapa ACTIONS de um broker (despacho direto, sem ACTION_TO_RPC).
function actionsMapOf(broker: string): string[] {
  const block = sliceBetween(broker, "const ACTIONS = {", "} as const;");
  return [...block.matchAll(/(\w+):\s*true/g)].map((m) => m[1]).sort();
}

// Bloco próprio de um handler: da assinatura até a próxima função de
// topo (a ordem entre handlers não importa — cada bloco é só o seu).
function handlerBlock(source: string, handlerName: string): string {
  const start = source.indexOf(`async function ${handlerName}(`);
  if (start < 0) throw new Error(`handler não encontrado: ${handlerName}`);
  const next = source.indexOf("\nasync function ", start + 1);
  const serveAt = source.indexOf("\nserve(", start + 1);
  const ends = [next, serveAt].filter((at) => at > start);
  const end = ends.length ? Math.min(...ends) : source.length;
  return source.slice(start, end);
}

function paramsReads(slice: string): string[] {
  const keys = new Set<string>();
  for (const match of slice.matchAll(/\bparams\.([A-Za-z_]+)/g)) {
    keys.add(match[1]);
  }
  return [...keys].sort();
}

// Argumentos de uma chamada .rpc("nome", { ... }) num broker.
function rpcCallArgs(source: string, rpcName: string): string[] {
  const pattern = new RegExp(`\\.rpc\\(\\s*["']${rpcName}["']`);
  const match = pattern.exec(source);
  if (!match) throw new Error(`chamada .rpc não encontrada: ${rpcName}`);
  const openBrace = source.indexOf("{", match.index + match[0].length);
  return extractObjectKeys(source, openBrace).keys.sort();
}

// Ações invocadas de fato por um cliente via this.invoke<...>("ação") —
// a união de tipos contém os mesmos nomes entre aspas e NÃO é invocação.
function invokedActions(client: string): string[] {
  const found = new Set<string>();
  const pattern =
    /invoke<(?:[^<>]|<[^<>]*>)*>\(\s*"([A-Za-z]+)"|invoke\(\s*"([A-Za-z]+)"/g;
  for (const match of client.matchAll(pattern)) {
    found.add(match[1] ?? match[2]);
  }
  return [...found].sort();
}

// Chaves do objeto literal de params de uma chamada do cliente.
function callSiteParams(client: string, action: string): string[] | null {
  const pattern = new RegExp(
    `invoke<(?:[^<>]|<[^<>]*>)*>\\(\\s*"${action}"|invoke\\(\\s*"${action}"`,
  );
  const match = pattern.exec(client);
  if (!match) return null;
  const openBrace = client.indexOf("{", match.index + match[0].length);
  if (openBrace < 0) return null;
  return extractObjectKeys(client, openBrace).keys.sort();
}

// Chaves declaradas no tipo inline de um método repassador (params: {...}).
// O bloco de tipo usa `;` como separador (não `,`), então as chaves são
// lidas por regex `chave?:` sobre o bloco delimitado pelas chaves — os
// tipos destes métodos não têm `:` dentro dos valores.
function methodTypeKeys(client: string, method: string): string[] {
  const start = client.indexOf(`static async ${method}`);
  if (start < 0) throw new Error(`método não encontrado: ${method}`);
  const paramsAt = client.indexOf("params", start);
  const openBrace = client.indexOf("{", paramsAt);
  let depth = 0;
  let end = openBrace;
  for (; end < client.length; end += 1) {
    if (client[end] === "{") depth += 1;
    else if (client[end] === "}") {
      depth -= 1;
      if (depth === 0) break;
    }
  }
  const block = client.slice(openBrace, end);
  const keys = [...block.matchAll(/([A-Za-z]+)\??:/g)].map((m) => m[1]);
  return [...new Set(keys)].sort();
}

// Dívida de frescor declarada: profile_rpc_get_business_operation
// nasceu na migration 20261113080000, depois da última geração do
// types.generated.ts, e é a ÚNICA função do contrato ausente dele.
// Sem efeito em runtime (os brokers usam cliente não tipado e chamam
// pelo nome), mas o conjunto fica travado: se outra função sumir dos
// tipos, ou esta entrar, a trava acusa e o comentário é revisto.
const GENERATED_MISSING = ["profile_rpc_get_business_operation"];

const ALL_RPCS = [
  ...Object.values(TERRITORIAL_ACTIONS),
  ...Object.values(SESSION_ACTIONS).filter(
    (rpc): rpc is string => rpc !== null,
  ),
  ...Object.values(PROFILE_ACTIONS),
  "get_user_roles",
];

// ---------------------------------------------------------------------------
// Linhagem comum aos três brokers
// ---------------------------------------------------------------------------

describe("varredura de argumentos dos brokers de despacho direto (onda 20)", () => {
  it(
    "cada função do contrato tem exatamente uma assinatura viva, vigente no arquivo esperado",
    () => {
      const { liveSignatures, vigente } = loadLineage();
      for (const name of [...ALL_RPCS, "check_user_mfa_required"]) {
        expect(liveSignatures.get(name)?.size, name).toBe(1);
        expect(vigente.get(name), name).toBeDefined();
        expect(vigente.get(name)!.file, name).toBe(VIGENTE_FILE[name]);
      }
    },
    180_000,
  );

  it(
    "broker x banco: os argumentos de cada handler são exatamente os parâmetros vigentes da RPC (e o types.generated corrobora)",
    () => {
      const { vigente } = loadLineage();
      const generated = read(TYPES_GENERATED_PATH);
      const territorial = read(TERRITORIAL_BROKER_PATH);
      const session = read(SESSION_BROKER_PATH);
      const profile = read(PROFILE_BROKER_PATH);
      const mfaPolicy = read(MFA_POLICY_PATH);

      const sources: Record<string, string> = {
        ...Object.fromEntries(
          Object.values(TERRITORIAL_ACTIONS).map((rpc) => [rpc, territorial]),
        ),
        get_active_profile: session,
        switch_active_profile: session,
        get_user_roles: mfaPolicy,
        ...Object.fromEntries(
          Object.values(PROFILE_ACTIONS).map((rpc) => [rpc, profile]),
        ),
      };

      for (const rpc of ALL_RPCS) {
        const keys = rpcCallArgs(sources[rpc], rpc);
        const def = vigente.get(rpc)!;
        const declared = def.params.map((param) => param.name).sort();
        expect(keys, rpc).toEqual(declared);
        const required = def.params
          .filter((param) => !param.hasDefault)
          .map((param) => param.name)
          .sort();
        for (const param of required) {
          expect(keys.includes(param), `${rpc} exige ${param}`).toBe(true);
        }
        if (GENERATED_MISSING.includes(rpc)) {
          expect(generated, rpc).not.toContain(`${rpc}: {`);
          continue;
        }
        const argsBlock = sliceBetween(generated, `${rpc}: {`, "Returns:");
        for (const param of declared) {
          expect(argsBlock, `${rpc} no types.generated`).toContain(param);
        }
      }
      // O conjunto das ausentes do types.generated é exatamente o
      // declarado — nenhuma outra função do contrato some dos tipos.
      const missing = ALL_RPCS.filter(
        (rpc) => !generated.includes(`${rpc}: {`),
      );
      expect(missing).toEqual(GENERATED_MISSING);
    },
    180_000,
  );
});

// ---------------------------------------------------------------------------
// territorial-group-admin-rpc
// ---------------------------------------------------------------------------

describe("varredura do broker territorial-group-admin-rpc (onda 20)", () => {
  it("broker: ACTIONS exato, despacho por ação e rejeição de ação fora do mapa", () => {
    const broker = read(TERRITORIAL_BROKER_PATH);
    expect(actionsMapOf(broker)).toEqual(
      Object.keys(TERRITORIAL_ACTIONS).sort(),
    );
    expect(broker).toContain("!(action in ACTIONS)");
    expect(broker).toContain('safeAction === \'saveGroup\'');
    expect(broker).toContain("requireAdmin(req)");
    for (const rpc of Object.values(TERRITORIAL_ACTIONS)) {
      expect(broker).toContain(`rpc('${rpc}'`);
    }
  });

  it("broker: as chaves de params lidas por ação são exatamente as declaradas", () => {
    const broker = read(TERRITORIAL_BROKER_PATH);
    const saveSlice = sliceBetween(
      broker,
      "if (safeAction === 'saveGroup') {",
      "} else {",
    );
    expect(paramsReads(saveSlice)).toEqual([
      "anchorCityId",
      "description",
      "groupId",
      "memberLocationIds",
      "name",
      "slug",
    ]);
    const statusSlice = sliceBetween(broker, "} else {", "auditLog({");
    expect(paramsReads(statusSlice)).toEqual(["groupId", "status"]);
  });

  it("sem cliente no app: nenhum arquivo de src/ invoca o broker nem as RPCs G43", () => {
    const files = readdirSync("src", { recursive: true })
      .map((entry) => String(entry))
      .filter((entry) => /\.tsx?$/.test(entry))
      // Specs/testes não são clientes (esta própria trava cita os nomes).
      .filter((entry) => !/\.(spec|test)\.tsx?$/.test(entry));
    const offenders: string[] = [];
    for (const file of files) {
      if (file.endsWith("types.generated.ts")) continue;
      const content = readFileSync(join("src", file), "utf8");
      if (
        content.includes("territorial-group-admin-rpc") ||
        content.includes("territorial_admin_save_group") ||
        content.includes("territorial_admin_set_group_status")
      ) {
        offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
  }, 180_000);

  it("rota exclusiva: a migration G43 revoga o acesso direto e concede só a service_role nas 2 funções", () => {
    const g43 = stripSqlLineComments(read(TERRITORIAL_G43_MIGRATION));
    expect(g43).toContain(
      "REVOKE ALL ON FUNCTION public.territorial_admin_save_group(UUID, TEXT, TEXT, TEXT, UUID, UUID[])",
    );
    expect(g43).toContain(
      "REVOKE ALL ON FUNCTION public.territorial_admin_set_group_status(UUID, TEXT)",
    );
    expect(g43).toContain("FROM PUBLIC, anon, authenticated;");
    expect(g43).toContain(
      "GRANT EXECUTE ON FUNCTION public.territorial_admin_save_group(UUID, TEXT, TEXT, TEXT, UUID, UUID[])",
    );
    expect(g43).toContain("TO service_role;");
  });
});

// ---------------------------------------------------------------------------
// session-rpc
// ---------------------------------------------------------------------------

describe("varredura do broker session-rpc (onda 20)", () => {
  it("cliente x broker: ações, união de tipos e nome da função em paridade exata", () => {
    const broker = read(SESSION_BROKER_PATH);
    const client = read(SESSION_CLIENT_PATH);

    expect(actionsMapOf(broker)).toEqual(Object.keys(SESSION_ACTIONS).sort());
    expect(broker).toContain("!(action in ACTIONS)");

    const unionStart = client.indexOf("export type SessionRpcAction =");
    const unionEnd = client.indexOf(";", unionStart);
    const clientActions = quotedSet(client.slice(unionStart, unionEnd));
    expect(clientActions).toEqual(Object.keys(SESSION_ACTIONS).sort());

    expect(invokedActions(client)).toEqual(Object.keys(SESSION_ACTIONS).sort());
    expect(client).toContain('FUNCTION_NAME = "session-rpc"');
  });

  it("cliente x broker: chaves de params por ação, com os aliases do broker travados como conjunto exato", () => {
    const broker = read(SESSION_BROKER_PATH);
    const client = read(SESSION_CLIENT_PATH);

    // O broker lê profileId com fallback profile_id (alias nunca
    // enviado pelo cliente) e exceptCurrent/except_current + reason.
    expect(paramsReads(handlerBlock(broker, "handleSwitchActiveProfile"))).toEqual([
      "profileId",
      "profile_id",
    ]);
    expect(paramsReads(handlerBlock(broker, "handleRevokeAllSessions"))).toEqual([
      "exceptCurrent",
      "except_current",
      "reason",
    ]);
    expect(paramsReads(handlerBlock(broker, "handleGetActiveProfile"))).toEqual([]);
    expect(paramsReads(handlerBlock(broker, "handleCheckMfaRequired"))).toEqual([]);

    // O cliente envia só as formas camelCase.
    expect(callSiteParams(client, "switchActiveProfile")).toEqual(["profileId"]);
    expect(callSiteParams(client, "revokeAllSessions")).toEqual([
      "exceptCurrent",
      "reason",
    ]);
    expect(client).not.toContain("profile_id");
    expect(client).not.toContain("except_current");
  });

  it("checkMfaRequired NÃO chama check_user_mfa_required: a política compartilhada chama get_user_roles e lê user_mfa_status", () => {
    const broker = read(SESSION_BROKER_PATH);
    const mfaPolicy = read(MFA_POLICY_PATH);

    // A RPC foi roteada pra service_role pela migration de sessão, mas
    // nenhum código a chama — dívida declarada, travada como ausência.
    expect(broker).not.toContain("check_user_mfa_required");
    expect(mfaPolicy).not.toContain("check_user_mfa_required");
    expect(broker).toContain("evaluateUserMfaPolicy");
    expect(mfaPolicy).toContain('"get_user_roles"');
    expect(mfaPolicy).toContain('{ _user_id: userId }');
    expect(mfaPolicy).toContain('.from("user_mfa_status")');
    // revokeAllSessions também não chama RPC: revoga no Supabase Auth.
    expect(handlerBlock(broker, "handleRevokeAllSessions")).toContain(
      "auth.admin.signOut",
    );
  });

  it("rota exclusiva: a migration de roteamento revoga o acesso direto e concede só a service_role", () => {
    const route = stripSqlLineComments(read(SESSION_ROUTE_MIGRATION));
    const client = read(SESSION_CLIENT_PATH);

    for (const signature of [
      "public.get_active_profile(uuid)",
      "public.switch_active_profile(uuid, uuid)",
      "public.check_user_mfa_required(uuid)",
    ]) {
      expect(route, signature).toContain(`REVOKE ALL ON FUNCTION ${signature}`);
      expect(route, signature).toContain(`GRANT EXECUTE ON FUNCTION ${signature}`);
    }
    expect(route).toContain("FROM PUBLIC, anon, authenticated;");
    expect(route).toContain("TO service_role;");

    for (const rpc of ["get_active_profile", "switch_active_profile"]) {
      expect(client, rpc).not.toContain(rpc);
    }
  });
});

// ---------------------------------------------------------------------------
// profile-rpc
// ---------------------------------------------------------------------------

// Handler de cada ação no broker.
const PROFILE_HANDLERS: Record<string, string> = {
  createPersonal: "handleCreatePersonal",
  createBusiness: "handleCreateBusiness",
  updateBusiness: "handleUpdateBusiness",
  getBusinessOperation: "handleGetBusinessOperation",
  deactivateBusiness: "handleDeactivateBusiness",
  createProfessional: "handleCreateProfessional",
  updateProfessionalData: "handleUpdateProfessionalData",
  deactivateProfessional: "handleDeactivateProfessional",
  updateOwnedProfile: "handleUpdateOwnedProfile",
  clearExpiredSuspension: "handleClearExpiredSuspension",
  updateHandle: "handleUpdateHandle",
  deleteProfile: "handleDeleteProfile",
  transferOwnership: "handleTransferOwnership",
  inviteMemberByEmail: "handleInviteMemberByEmail",
  getAccessibleProfiles: "handleGetAccessibleProfiles",
  getVisibleContact: "handleGetVisibleContact",
};

// Chaves de params que o broker lê por ação (incl. aliases declarados).
const PROFILE_BROKER_READS: Record<string, string[]> = {
  createPersonal: [
    "avatarUrl",
    "bio",
    "city",
    "displayName",
    "name",
    "neighborhood",
    "publicLocationVisibility",
    "shortBio",
    "street",
    "username",
  ],
  createBusiness: [
    "addressPatch",
    "businessHours",
    "businessPatch",
    "contactChannels",
    "operationId",
  ],
  updateBusiness: [
    "addressPatch",
    "businessHours",
    "businessPatch",
    "contactChannels",
    "operationId",
    "profileId",
  ],
  getBusinessOperation: ["operationId"],
  deactivateBusiness: ["profileId"],
  createProfessional: [
    "avatarUrl",
    "bio",
    "displayName",
    "extensionData",
    "handle",
    "professionalPatch",
  ],
  updateProfessionalData: ["patch", "profileId"],
  deactivateProfessional: ["profileId"],
  updateOwnedProfile: ["newUsername", "patch", "profileId"],
  clearExpiredSuspension: ["profileId"],
  updateHandle: ["newHandle", "p_new_handle", "p_profile_id", "profileId"],
  deleteProfile: ["p_profile_id", "profileId"],
  transferOwnership: [
    "newOwnerUserId",
    "p_new_owner_user_id",
    "p_profile_id",
    "profileId",
  ],
  inviteMemberByEmail: [
    "email",
    "p_email",
    "p_profile_id",
    "p_role",
    "profileId",
    "role",
  ],
  getAccessibleProfiles: ["profileIds", "profileType", "targetUserId"],
  getVisibleContact: ["profileId"],
};

// Aliases legados que o broker aceita e o cliente nunca envia.
const PROFILE_ALIASES = [
  "p_email",
  "p_new_handle",
  "p_new_owner_user_id",
  "p_profile_id",
  "p_role",
];

describe("varredura do broker profile-rpc (onda 20)", () => {
  it("cliente x broker: ações, união de tipos e nome da função em paridade exata", () => {
    const broker = read(PROFILE_BROKER_PATH);
    const client = read(PROFILE_CLIENT_PATH);

    expect(actionsMapOf(broker)).toEqual(Object.keys(PROFILE_ACTIONS).sort());
    expect(broker).toContain("!(action in ACTIONS)");

    const unionStart = client.indexOf("type ProfileRpcAction =");
    const unionEnd = client.indexOf(";", unionStart);
    const clientActions = quotedSet(client.slice(unionStart, unionEnd));
    expect(clientActions).toEqual(Object.keys(PROFILE_ACTIONS).sort());

    expect(invokedActions(client)).toEqual(Object.keys(PROFILE_ACTIONS).sort());
    expect(client).toContain('FUNCTION_NAME = "profile-rpc"');

    // Cada ação despacha pro seu handler e cada handler chama a sua RPC.
    for (const [action, handler] of Object.entries(PROFILE_HANDLERS)) {
      expect(broker, action).toContain(`case "${action}":`);
      expect(broker, action).toContain(`return ${handler}(`);
      expect(handlerBlock(broker, handler), action).toContain(
        `"${PROFILE_ACTIONS[action]}"`,
      );
    }
  });

  it("cliente x broker: as chaves que o broker lê são as que o cliente envia, por ação (aliases à parte)", () => {
    const broker = read(PROFILE_BROKER_PATH);
    const client = read(PROFILE_CLIENT_PATH);

    for (const [action, reads] of Object.entries(PROFILE_BROKER_READS)) {
      expect(
        paramsReads(handlerBlock(broker, PROFILE_HANDLERS[action])),
        action,
      ).toEqual(reads);
    }

    // Métodos com objeto literal na chamada: chaves exatas.
    const literalCalls: Record<string, string[]> = {
      getBusinessOperation: ["operationId"],
      deactivateBusiness: ["profileId"],
      updateProfessionalData: ["patch", "profileId"],
      deactivateProfessional: ["profileId"],
      updateOwnedProfile: ["newUsername", "patch", "profileId"],
      clearExpiredSuspension: ["profileId"],
      updateHandle: ["newHandle", "profileId"],
      deleteProfile: ["profileId"],
      transferOwnership: ["newOwnerUserId", "profileId"],
      inviteMemberByEmail: ["email", "profileId", "role"],
      getVisibleContact: ["profileId"],
    };
    for (const [action, keys] of Object.entries(literalCalls)) {
      expect(callSiteParams(client, action), action).toEqual(keys);
    }
    // updateBusiness espalha os params tipados + profileId.
    const updateBusinessCall = callSiteParams(client, "updateBusiness");
    expect(updateBusinessCall).toEqual(["profileId"]);

    // Métodos repassadores: as chaves vivem no tipo inline do método e
    // são exatamente as leituras do broker (sem os aliases).
    for (const action of [
      "createPersonal",
      "createBusiness",
      "createProfessional",
    ]) {
      const expected = PROFILE_BROKER_READS[action].filter(
        (key) => !PROFILE_ALIASES.includes(key),
      );
      expect(methodTypeKeys(client, action), action).toEqual(expected);
    }
    // getAccessibleProfiles: o tipo é a união AccessibleProfilesParams.
    const accessibleBlock = sliceBetween(
      client,
      "export type AccessibleProfilesParams =",
      "const FUNCTION_NAME",
    );
    const accessibleKeys = [
      ...new Set(
        [...accessibleBlock.matchAll(/([A-Za-z]+)\??:/g)].map((m) => m[1]),
      ),
    ].sort();
    expect(accessibleKeys).toEqual(PROFILE_BROKER_READS.getAccessibleProfiles);

    // O cliente nunca envia os aliases p_* que o broker aceita.
    for (const alias of PROFILE_ALIASES) {
      expect(client, alias).not.toContain(alias);
    }
  });

  it("rota exclusiva: as migrations donas revogam o acesso direto e concedem só a service_role; o cliente não chama as RPCs direto", () => {
    const client = read(PROFILE_CLIENT_PATH);
    const ownerMigrations: Record<string, string> = {
      profile_rpc_create_personal: VIGENTE_FILE.profile_rpc_create_personal,
      profile_rpc_create_business:
        "20260909232757_broker_owned_business_lifecycle_g36.sql",
      profile_rpc_update_business:
        "20260909232757_broker_owned_business_lifecycle_g36.sql",
      profile_rpc_deactivate_business:
        "20260909232757_broker_owned_business_lifecycle_g36.sql",
      profile_rpc_get_business_operation:
        "20261113080000_business_transactional_address_idempotency.sql",
      profile_rpc_create_professional:
        "20260909222928_server_own_professional_data_mutations_g35.sql",
      profile_rpc_update_professional_data:
        "20260909222928_server_own_professional_data_mutations_g35.sql",
      profile_rpc_deactivate_professional:
        "20260909222928_server_own_professional_data_mutations_g35.sql",
      profile_rpc_update_owned_profile:
        "20260909230042_broker_owned_profile_self_service_g36.sql",
      profile_rpc_clear_expired_suspension:
        "20260909230042_broker_owned_profile_self_service_g36.sql",
      profile_rpc_update_profile_handle:
        "20260707232826_route_profile_mutation_rpcs_through_edge_function.sql",
      profile_rpc_delete_profile:
        "20260707232826_route_profile_mutation_rpcs_through_edge_function.sql",
      profile_rpc_transfer_profile_ownership:
        "20260707232826_route_profile_mutation_rpcs_through_edge_function.sql",
      profile_rpc_invite_profile_member_by_email:
        "20260707232826_route_profile_mutation_rpcs_through_edge_function.sql",
      profile_rpc_get_accessible_profiles:
        "20260718100000_harden_profile_pii_read_boundaries.sql",
      profile_rpc_get_visible_contact:
        "20260718100000_harden_profile_pii_read_boundaries.sql",
    };
    for (const [rpc, file] of Object.entries(ownerMigrations)) {
      const sql = stripSqlLineComments(read(`supabase/migrations/${file}`));
      expect(sql, rpc).toContain(`REVOKE ALL ON FUNCTION public.${rpc}(`);
      expect(sql, rpc).toContain(`GRANT EXECUTE ON FUNCTION public.${rpc}(`);
      expect(sql, rpc).toContain("TO service_role");
      expect(client, rpc).not.toContain(rpc);
    }
  });
});
