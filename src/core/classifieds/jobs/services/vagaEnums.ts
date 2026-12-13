/**
 * Enums de classificacao da vaga (contrato/modalidade/nivel) —
 * canonizacao unica nas 3 camadas (onda 22). Enums de ciclo de
 * vida/destaque/canal (status/urgencia/highlight_type/
 * application_channel) — idem, onda 23. Modo salarial
 * (salary_mode) — convergencia da copia local do mapper, onda 24.
 *
 * Contrato do proprio sistema, nenhum valor novo: as colunas sao
 * ENUM do Postgres e a migration 20260920004231 (reconcile MVP)
 * fixou os conjuntos canonicos gravados:
 * - vaga_contrato:   CLT, PJ, estagio, temporario, freelancer, aprendiz
 * - vaga_modalidade: presencial, hibrido, remoto
 * - vaga_nivel:      junior, pleno, senior, especialista, gerente,
 *                    diretor, estagio, auxiliar
 * O banco ja recusa escrita direta fora do ENUM — por isso esta
 * onda NAO cria migration: o buraco era o app. A uniao de tipos do
 * app (vagas.types) e os rotulos (CONTRATO_LABELS etc.) aceitam
 * tambem as formas legadas/de exibicao ("clt", "Temporário",
 * "Presencial", "Júnior", "estagiario"...), e era isso que o
 * formulario de publicacao oferecia: escolher "Temporário" gravava
 * a forma de exibicao crua e o ENUM recusava com erro cru do banco.
 * A leitura publica passava a forma legada adiante sem canonizar e
 * os fallbacks divergiam do admin ('Pleno' aqui, 'junior' la).
 *
 * Regra unica: alias conhecido vira o canonico; desconhecido vira
 * null (ausencia) — a leitura aplica o fallback seguro de cada
 * superficie e a escrita recusa em PT antes de gravar.
 */
import type {
  VagaApplicationChannel,
  VagaContrato,
  VagaHighlightType,
  VagaModalidade,
  VagaNivel,
  VagaSalaryMode,
  VagaStatus,
  VagaUrgencia,
} from "../types/vagas.types";

export type VagaContratoCanonico = Extract<
  VagaContrato,
  "CLT" | "PJ" | "estagio" | "temporario" | "freelancer" | "aprendiz"
>;
export type VagaModalidadeCanonica = Extract<
  VagaModalidade,
  "presencial" | "hibrido" | "remoto"
>;
export type VagaNivelCanonico = Extract<
  VagaNivel,
  | "junior"
  | "pleno"
  | "senior"
  | "especialista"
  | "gerente"
  | "diretor"
  | "estagio"
  | "auxiliar"
>;

export const VAGA_CONTRATO_CANONICAL: readonly VagaContratoCanonico[] = [
  "CLT",
  "PJ",
  "estagio",
  "temporario",
  "freelancer",
  "aprendiz",
] as const;

export const VAGA_MODALIDADE_CANONICAL: readonly VagaModalidadeCanonica[] = [
  "presencial",
  "hibrido",
  "remoto",
] as const;

export const VAGA_NIVEL_CANONICAL: readonly VagaNivelCanonico[] = [
  "junior",
  "pleno",
  "senior",
  "especialista",
  "gerente",
  "diretor",
  "estagio",
  "auxiliar",
] as const;

/** Toda forma aceita pelo app (uniao de tipos + rotulos) -> canonico. */
const CONTRATO_ALIASES: Readonly<Record<string, VagaContratoCanonico>> = {
  CLT: "CLT",
  clt: "CLT",
  PJ: "PJ",
  pj: "PJ",
  "Estágio": "estagio",
  estagio: "estagio",
  estagiario: "estagio",
  "Temporário": "temporario",
  temporario: "temporario",
  Freelance: "freelancer",
  freelancer: "freelancer",
  aprendiz: "aprendiz",
};

const MODALIDADE_ALIASES: Readonly<Record<string, VagaModalidadeCanonica>> = {
  Presencial: "presencial",
  presencial: "presencial",
  "Híbrido": "hibrido",
  hibrido: "hibrido",
  Remoto: "remoto",
  remoto: "remoto",
};

const NIVEL_ALIASES: Readonly<Record<string, VagaNivelCanonico>> = {
  "Júnior": "junior",
  junior: "junior",
  Pleno: "pleno",
  pleno: "pleno",
  "Sênior": "senior",
  senior: "senior",
  Especialista: "especialista",
  especialista: "especialista",
  gerente: "gerente",
  diretor: "diretor",
  "Estágio": "estagio",
  estagio: "estagio",
  auxiliar: "auxiliar",
};

function normalizeEnum<T extends string>(
  value: unknown,
  aliases: Readonly<Record<string, T>>,
): T | null {
  if (typeof value !== "string") return null;
  return aliases[value] ?? null;
}

export function normalizeVagaContrato(value: unknown): VagaContratoCanonico | null {
  return normalizeEnum(value, CONTRATO_ALIASES);
}

export function normalizeVagaModalidade(value: unknown): VagaModalidadeCanonica | null {
  return normalizeEnum(value, MODALIDADE_ALIASES);
}

export function normalizeVagaNivel(value: unknown): VagaNivelCanonico | null {
  return normalizeEnum(value, NIVEL_ALIASES);
}

function assertValidEnum(
  value: string | null | undefined,
  normalize: (value: unknown) => string | null,
  campo: string,
): void {
  if (value === undefined || value === null) return;
  if (normalize(value) === null) {
    throw new Error(`${campo} da vaga e invalido.`);
  }
}

export function assertValidVagaContrato(value: string | null | undefined): void {
  assertValidEnum(value, normalizeVagaContrato, "O tipo de contrato");
}

export function assertValidVagaModalidade(value: string | null | undefined): void {
  assertValidEnum(value, normalizeVagaModalidade, "A modalidade");
}

export function assertValidVagaNivel(value: string | null | undefined): void {
  assertValidEnum(value, normalizeVagaNivel, "O nivel");
}

/**
 * Onda 23 — enums de ciclo de vida/destaque/canal (status,
 * urgencia, highlight_type, application_channel).
 *
 * Conjuntos canonicos dos ENUMs vigentes, nenhum valor novo:
 * - vaga_status (20260920004231): draft, pending_review,
 *   published, paused, closed, expired, rejected, removed
 * - vaga_urgencia (20260416110000 + 'extrema' em 20260417100000):
 *   normal, urgente, extrema
 * - vaga_highlight_type (G5 20260830131902): none, premium,
 *   sponsored, featured
 * - vaga_application_channel (G5 20260830131902): internal,
 *   whatsapp, email, external_url, phone
 * Diferente de contrato/modalidade/nivel, estes quatro NAO tem
 * forma legada/de exibicao na uniao de tipos nem nos rotulos
 * (os rotulos sao indexados PELO canonico) — por isso nao ha
 * alias: o normalizador e a identidade no conjunto e null fora
 * dele. O banco ja recusa escrita direta fora do ENUM — nenhuma
 * migration nova: o buraco era o app, que tinha TRES copias dos
 * conjuntos (mapper publico, admin e nenhuma na escrita):
 * assertValidVagaWrite nem conhecia os quatro campos e
 * create/update gravavam o valor cru do chamador, que o ENUM
 * recusava com erro cru do banco.
 */
export const VAGA_STATUS_CANONICAL: readonly VagaStatus[] = [
  "draft",
  "pending_review",
  "published",
  "paused",
  "closed",
  "expired",
  "rejected",
  "removed",
] as const;

export const VAGA_URGENCIA_CANONICAL: readonly VagaUrgencia[] = [
  "normal",
  "urgente",
  "extrema",
] as const;

export const VAGA_HIGHLIGHT_TYPE_CANONICAL: readonly VagaHighlightType[] = [
  "none",
  "premium",
  "sponsored",
  "featured",
] as const;

export const VAGA_APPLICATION_CHANNEL_CANONICAL: readonly VagaApplicationChannel[] = [
  "internal",
  "whatsapp",
  "email",
  "external_url",
  "phone",
] as const;

function identityAliases<T extends string>(
  canonical: readonly T[],
): Readonly<Record<string, T>> {
  return Object.fromEntries(canonical.map((value) => [value, value]));
}

const STATUS_ALIASES = identityAliases(VAGA_STATUS_CANONICAL);
const URGENCIA_ALIASES = identityAliases(VAGA_URGENCIA_CANONICAL);
const HIGHLIGHT_TYPE_ALIASES = identityAliases(VAGA_HIGHLIGHT_TYPE_CANONICAL);
const APPLICATION_CHANNEL_ALIASES = identityAliases(VAGA_APPLICATION_CHANNEL_CANONICAL);

export function normalizeVagaStatus(value: unknown): VagaStatus | null {
  return normalizeEnum(value, STATUS_ALIASES);
}

export function normalizeVagaUrgencia(value: unknown): VagaUrgencia | null {
  return normalizeEnum(value, URGENCIA_ALIASES);
}

export function normalizeVagaHighlightType(value: unknown): VagaHighlightType | null {
  return normalizeEnum(value, HIGHLIGHT_TYPE_ALIASES);
}

export function normalizeVagaApplicationChannel(value: unknown): VagaApplicationChannel | null {
  return normalizeEnum(value, APPLICATION_CHANNEL_ALIASES);
}

export function assertValidVagaStatus(value: string | null | undefined): void {
  assertValidEnum(value, normalizeVagaStatus, "O status");
}

export function assertValidVagaUrgencia(value: string | null | undefined): void {
  assertValidEnum(value, normalizeVagaUrgencia, "A urgencia");
}

export function assertValidVagaHighlightType(value: string | null | undefined): void {
  assertValidEnum(value, normalizeVagaHighlightType, "O destaque");
}

export function assertValidVagaApplicationChannel(value: string | null | undefined): void {
  assertValidEnum(value, normalizeVagaApplicationChannel, "O canal de candidatura");
}

/**
 * Onda 24 — modo salarial (salary_mode) convergido pra ca.
 *
 * Conjunto canonico do ENUM vigente vaga_salary_mode: nasceu em
 * 20260416180000 (fixed, range, a_combinar) e o G5
 * 20260830131902 o recriou com exatamente os mesmos 3 rotulos.
 * Como os quatro da onda 23, NAO tem forma legada/de exibicao na
 * uniao de tipos (VagaSalaryMode e exatamente o conjunto) — o
 * normalizador e a identidade no conjunto e null fora dele.
 * O banco ja recusa escrita direta fora do ENUM — nenhuma
 * migration nova: o defeito era de organizacao, nao de portao.
 * Ate a onda 23 o conjunto vivia numa copia local do mapper
 * (SALARY_MODES) usada pela leitura, pelo merge de update e
 * pelo portao de escrita — enquanto os outros sete enums ja
 * tinham convergido pra ca nas ondas 22/23. E o VagasService
 * ainda gravava salary_mode cru no create/update, sem passar
 * pelo normalizador que os demais campos usam. Agora a
 * implementacao e unica: leitura e merge caem pro fallback
 * 'a_combinar' de sempre via normalizeVagaSalaryMode, a
 * escrita julga com assertValidVagaSalaryMode e o servico
 * grava o canonico.
 */
export const VAGA_SALARY_MODE_CANONICAL: readonly VagaSalaryMode[] = [
  "fixed",
  "range",
  "a_combinar",
] as const;

const SALARY_MODE_ALIASES = identityAliases(VAGA_SALARY_MODE_CANONICAL);

export function normalizeVagaSalaryMode(value: unknown): VagaSalaryMode | null {
  return normalizeEnum(value, SALARY_MODE_ALIASES);
}

export function assertValidVagaSalaryMode(value: string | null | undefined): void {
  assertValidEnum(value, normalizeVagaSalaryMode, "O modo salarial");
}
