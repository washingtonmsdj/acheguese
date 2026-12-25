/**
 * groupCreateWriteGate — portão de escrita da criação de grupo (onda 23)
 *
 * Juiz único do que CommunityGroupsService.createGroup grava em
 * `groups`. Os números e conjuntos não são inventados — são o contrato
 * que o próprio sistema já declara:
 * - formulário (CreateGroupDialog): nome obrigatório com maxLength 60
 *   (o botão de criar desabilita com nome vazio/só espaços) e descrição
 *   com maxLength 300;
 * - taxonomia (groupTaxonomy): categoria só sai do conjunto fechado
 *   GROUP_CATEGORIES, que é o que o seletor oferece e os filtros casam;
 *   o caso especial "vizinhanca" é do próprio serviço (deriva o type
 *   "neighborhood" do enum group_type) e segue aceito;
 * - banco (20260502090000): CHECKs de governança — join_policy IN
 *   ('open','approval','invite'), posting_policy IN
 *   ('members','admins','moderators'), member_visibility IN
 *   ('public','members','members_count_public','hidden'), media_policy
 *   IN ('auto_preview','manual_download','text_only'); os padrões do
 *   portão são os mesmos defaults que o serviço já aplicava;
 * - banco (20260429000000): location_id é UUID com FK pra locations —
 *   o hook já exige o bairro ("Bairro obrigatorio para criar grupo");
 *   UUID malformado só morria no erro cru do Postgres (22P02).
 * - regras: nenhum contrato declara teto (coluna TEXT, formulário sem
 *   maxLength) — o portão julga só o tipo: lista de textos, aparados e
 *   sem vazios, como o hook já normalizava ao montar o payload; teto
 *   novo seria número inventado e fica fora.
 * Sem este portão, quem chama o serviço direto gravava nome
 * vazio/gigante, descrição gigante, categoria inventada (que nasce
 * órfã: nenhum filtro casa), política fora do CHECK (erro cru do
 * banco) e location_id inválido.
 */

import { GROUP_CATEGORIES } from "@/shared/constants/groupTaxonomy";
import { isValidUUID } from "@/shared/utils/validation";

export const GROUP_NAME_MAX_LENGTH = 60;
export const GROUP_DESCRIPTION_MAX_LENGTH = 300;

export const GROUP_JOIN_POLICIES = ["open", "approval", "invite"] as const;
export const GROUP_POSTING_POLICIES = [
  "members",
  "admins",
  "moderators",
] as const;
export const GROUP_MEMBER_VISIBILITIES = [
  "public",
  "members",
  "members_count_public",
  "hidden",
] as const;
export const GROUP_MEDIA_POLICIES = [
  "auto_preview",
  "manual_download",
  "text_only",
] as const;

const GROUP_CATEGORY_SET: ReadonlySet<string> = new Set([
  ...GROUP_CATEGORIES.map((category) => category.id),
  // Caso especial declarado pelo próprio serviço: deriva o type
  // "neighborhood" do enum group_type (20260418080000).
  "vizinhanca",
]);

const GROUP_JOIN_POLICY_SET: ReadonlySet<string> = new Set(
  GROUP_JOIN_POLICIES,
);
const GROUP_POSTING_POLICY_SET: ReadonlySet<string> = new Set(
  GROUP_POSTING_POLICIES,
);
const GROUP_MEMBER_VISIBILITY_SET: ReadonlySet<string> = new Set(
  GROUP_MEMBER_VISIBILITIES,
);
const GROUP_MEDIA_POLICY_SET: ReadonlySet<string> = new Set(
  GROUP_MEDIA_POLICIES,
);

export function assertValidGroupName(raw: unknown): string {
  if (typeof raw !== "string") {
    throw new Error("Nome do grupo inválido.");
  }
  const name = raw.trim();
  if (name.length === 0) {
    throw new Error("Nome do grupo é obrigatório.");
  }
  if (name.length > GROUP_NAME_MAX_LENGTH) {
    throw new Error(
      `Nome do grupo deve ter no máximo ${GROUP_NAME_MAX_LENGTH} caracteres.`,
    );
  }
  return name;
}

export function sanitizeGroupDescription(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "string") {
    throw new Error("Descrição do grupo inválida.");
  }
  const description = raw.trim();
  if (description.length > GROUP_DESCRIPTION_MAX_LENGTH) {
    throw new Error(
      `Descrição do grupo deve ter no máximo ${GROUP_DESCRIPTION_MAX_LENGTH} caracteres.`,
    );
  }
  return description.length > 0 ? description : null;
}

/**
 * Categoria julgada: ausente/vazia volta undefined (o serviço grava o
 * padrão "geral" e deriva o type "community", como já fazia); presente
 * precisa estar no conjunto fechado da taxonomia ou ser o caso
 * especial "vizinhanca" do próprio serviço.
 */
export function sanitizeGroupCategory(raw: unknown): string | undefined {
  if (raw === null || raw === undefined || raw === "") return undefined;
  if (typeof raw !== "string" || !GROUP_CATEGORY_SET.has(raw)) {
    throw new Error("Categoria do grupo inválida.");
  }
  return raw;
}

export function assertValidGroupLocationId(raw: unknown): string {
  if (typeof raw !== "string" || !isValidUUID(raw)) {
    throw new Error("Bairro do grupo é obrigatório.");
  }
  return raw;
}

export function sanitizeGroupJoinPolicy(
  raw: unknown,
  isPrivate: boolean,
): string {
  if (raw === null || raw === undefined || raw === "") {
    return isPrivate ? "approval" : "open";
  }
  if (typeof raw !== "string" || !GROUP_JOIN_POLICY_SET.has(raw)) {
    throw new Error("Política de entrada do grupo inválida.");
  }
  return raw;
}

export function sanitizeGroupPostingPolicy(raw: unknown): string {
  if (raw === null || raw === undefined || raw === "") return "members";
  if (typeof raw !== "string" || !GROUP_POSTING_POLICY_SET.has(raw)) {
    throw new Error("Política de postagem do grupo inválida.");
  }
  return raw;
}

export function sanitizeGroupMemberVisibility(raw: unknown): string {
  if (raw === null || raw === undefined || raw === "") {
    return "members_count_public";
  }
  if (typeof raw !== "string" || !GROUP_MEMBER_VISIBILITY_SET.has(raw)) {
    throw new Error("Visibilidade de membros do grupo inválida.");
  }
  return raw;
}

export function sanitizeGroupMediaPolicy(raw: unknown): string {
  if (raw === null || raw === undefined || raw === "") {
    return "manual_download";
  }
  if (typeof raw !== "string" || !GROUP_MEDIA_POLICY_SET.has(raw)) {
    throw new Error("Política de mídia do grupo inválida.");
  }
  return raw;
}

/**
 * Regras: sem teto declarado em nenhum contrato — julga só o tipo
 * (lista de textos), apara cada regra e descarta vazias, como o hook
 * já normalizava; lista vazia/ausente grava null, como o serviço já
 * fazia com `rules?.join("\n") || null`.
 */
/**
 * Texto do formulário (uma regra por linha) → lista do payload.
 * Texto limpo/só espaços é escolha do usuário: lista vazia (o portão
 * grava null), nunca as regras padrão — o padrão é só o pré-preenchimento
 * inicial editável, não um fallback de submit.
 */
export function parseGroupRulesText(
  raw: string | null | undefined,
): string[] {
  if (!raw) return [];
  return raw
    .split("\n")
    .map((rule) => rule.trim())
    .filter(Boolean);
}

export function sanitizeGroupRules(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (!Array.isArray(raw)) {
    throw new Error("Regras do grupo inválidas.");
  }
  const rules: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") {
      throw new Error("Regras do grupo inválidas.");
    }
    const rule = item.trim();
    if (rule.length > 0) rules.push(rule);
  }
  return rules.length > 0 ? rules.join("\n") : null;
}
