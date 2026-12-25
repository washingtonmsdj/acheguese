/**
 * Rascunhos locais do CreatePostModal.
 *
 * Persistência client-side (localStorage) por perfil ativo. Snapshot enxuto
 * dos campos textuais do composer — não persiste imagens/uploads.
 *
 * ⚠️ O conteúdo é **criptografado** com AES-GCM antes de ir para o
 * localStorage (ver `postDraftCrypto.ts`). Snapshots antigos em texto puro
 * são migrados automaticamente na primeira leitura.
 *
 * `updatedAt` é o único timestamp do contrato público. `savedAt` existe apenas
 * no shape persistido legado e é convertido durante a leitura.
 */

import {
  decryptString,
  encryptString,
  isEncryptedEnvelope,
  purgeCryptoKey,
} from "./postDraftCrypto";

const STORAGE_PREFIX = "community:post-draft:v1:";

export interface PostDraftSnapshot {
  intent: string;
  distributionLevel: "street" | "neighborhood" | "region" | "city";
  genericDescription: string;
  pollQuestion: string;
  pollOptions: string[];
  problemLocation: string;
  problemCategory: string;
  problemSeverity: "baixa" | "media" | "alta" | "critica";
  problemRecurrence: "pontual" | "frequente" | "constante";
  problemDescription: string;
  eventDate: string;
  eventTime: string;
  eventPlace: string;
  eventLimit: string;
  eventDescription: string;
  updatedAt: number;
}

export type PostDraftPayload = Omit<PostDraftSnapshot, "updatedAt">;

function keyFor(profileId: string): string {
  return `${STORAGE_PREFIX}${profileId}`;
}

function cryptoScopeFor(profileId: string): string {
  return `post-draft:${profileId}`;
}

function isBrowser(): boolean {
  return typeof window !== "undefined" && !!window.localStorage;
}

const DISTRIBUTION_LEVELS = ["street", "neighborhood", "region", "city"] as const;
const PROBLEM_SEVERITIES = ["baixa", "media", "alta", "critica"] as const;
const PROBLEM_RECURRENCES = ["pontual", "frequente", "constante"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function textField(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function enumField<T extends string>(
  value: unknown,
  allowed: readonly T[],
): T | null {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : null;
}

/**
 * O snapshot vem de localStorage (JSON.parse): o cast antigo deixava campo
 * corrompido atravessar e quebrar hasMeaningfulDraft/composer (.trim em
 * nao-string, pollOptions nao-array). Construcao explicita: campo sem tipo
 * provado descarta o rascunho inteiro em vez de inventar texto; chave
 * desconhecida nao atravessa.
 */
function canonicalizePersistedSnapshot(
  parsed: unknown,
): PostDraftSnapshot | null {
  if (!isRecord(parsed)) return null;

  const updatedAt =
    typeof parsed.updatedAt === "number" && Number.isFinite(parsed.updatedAt)
      ? parsed.updatedAt
      : typeof parsed.savedAt === "number" && Number.isFinite(parsed.savedAt)
        ? parsed.savedAt
        : null;
  if (updatedAt === null) return null;

  const intent = textField(parsed.intent);
  const distributionLevel = enumField(parsed.distributionLevel, DISTRIBUTION_LEVELS);
  const genericDescription = textField(parsed.genericDescription);
  const pollQuestion = textField(parsed.pollQuestion);
  const pollOptions =
    Array.isArray(parsed.pollOptions) &&
    parsed.pollOptions.every((option) => typeof option === "string")
      ? (parsed.pollOptions as string[])
      : null;
  const problemLocation = textField(parsed.problemLocation);
  const problemCategory = textField(parsed.problemCategory);
  const problemSeverity = enumField(parsed.problemSeverity, PROBLEM_SEVERITIES);
  const problemRecurrence = enumField(parsed.problemRecurrence, PROBLEM_RECURRENCES);
  const problemDescription = textField(parsed.problemDescription);
  const eventDate = textField(parsed.eventDate);
  const eventTime = textField(parsed.eventTime);
  const eventPlace = textField(parsed.eventPlace);
  const eventLimit = textField(parsed.eventLimit);
  const eventDescription = textField(parsed.eventDescription);

  if (
    intent === null ||
    distributionLevel === null ||
    genericDescription === null ||
    pollQuestion === null ||
    pollOptions === null ||
    problemLocation === null ||
    problemCategory === null ||
    problemSeverity === null ||
    problemRecurrence === null ||
    problemDescription === null ||
    eventDate === null ||
    eventTime === null ||
    eventPlace === null ||
    eventLimit === null ||
    eventDescription === null
  ) {
    return null;
  }

  return {
    intent,
    distributionLevel,
    genericDescription,
    pollQuestion,
    pollOptions: [...pollOptions],
    problemLocation,
    problemCategory,
    problemSeverity,
    problemRecurrence,
    problemDescription,
    eventDate,
    eventTime,
    eventPlace,
    eventLimit,
    eventDescription,
    updatedAt,
  };
}

async function persistEncrypted(
  profileId: string,
  snapshot: PostDraftSnapshot,
): Promise<void> {
  const serialized = JSON.stringify(snapshot);
  const ciphertext = await encryptString(cryptoScopeFor(profileId), serialized);
  window.localStorage.setItem(keyFor(profileId), ciphertext);
}

export async function savePostDraft(
  profileId: string,
  snapshot: PostDraftPayload,
): Promise<PostDraftSnapshot | null> {
  if (!isBrowser() || !profileId) return null;
  try {
    const payload: PostDraftSnapshot = {
      ...snapshot,
      updatedAt: Date.now(),
    };
    await persistEncrypted(profileId, payload);
    return payload;
  } catch {
    return null;
  }
}

export async function loadPostDraft(
  profileId: string,
): Promise<PostDraftSnapshot | null> {
  if (!isBrowser() || !profileId) return null;
  try {
    const raw = window.localStorage.getItem(keyFor(profileId));
    if (!raw) return null;

    const scope = cryptoScopeFor(profileId);
    const plaintext = await decryptString(scope, raw);
    if (!plaintext) return null;

    const parsed: unknown = JSON.parse(plaintext);
    if (!isRecord(parsed)) return null;

    const canonical = canonicalizePersistedSnapshot(parsed);
    if (!canonical) return null;

    const hasLegacyTimestamp =
      typeof parsed.savedAt === "number" ||
      typeof parsed.updatedAt !== "number";

    // Migração transparente: plaintext e formatos com `savedAt` são sempre
    // regravados no envelope criptografado e no contrato canônico atual.
    if (!isEncryptedEnvelope(raw) || hasLegacyTimestamp) {
      try {
        await persistEncrypted(profileId, canonical);
      } catch {
        // best-effort: a leitura continua válida mesmo se a regravação falhar.
      }
    }

    return canonical;
  } catch {
    return null;
  }
}

export function clearPostDraft(profileId: string): void {
  if (!isBrowser() || !profileId) return;
  try {
    window.localStorage.removeItem(keyFor(profileId));
  } catch {
    // no-op
  }
  void purgeCryptoKey(cryptoScopeFor(profileId));
}

export type DraftAutosaveAction = "save" | "clear" | "none";

/**
 * Decisão única do autosave do composer (onda 319B).
 *
 * Apagar todo o texto depois de ter conteúdo é uma edição como outra:
 * sem o `clear`, o snapshot antigo continuava no dispositivo e a próxima
 * abertura oferecia "Continuar rascunho" com o texto que a pessoa apagou.
 * Composer que já abre vazio (`hadMeaningful` falso) nunca apaga o
 * rascunho guardado — ele ainda pode ser restaurado pelo banner.
 */
export function resolveDraftAutosaveAction(input: {
  meaningful: boolean;
  hadMeaningful: boolean;
}): DraftAutosaveAction {
  if (input.meaningful) return "save";
  return input.hadMeaningful ? "clear" : "none";
}

export function hasMeaningfulDraft(
  snapshot: PostDraftPayload | PostDraftSnapshot,
): boolean {
  return (
    snapshot.genericDescription.trim().length > 0 ||
    snapshot.pollQuestion.trim().length > 0 ||
    snapshot.pollOptions.some((opt) => opt.trim().length > 0) ||
    snapshot.problemDescription.trim().length > 0 ||
    snapshot.problemLocation.trim().length > 0 ||
    snapshot.problemCategory.trim().length > 0 ||
    snapshot.eventDescription.trim().length > 0 ||
    snapshot.eventPlace.trim().length > 0
  );
}
