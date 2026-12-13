/**
 * groupMessageWriteGate — portão de escrita das interações de grupo
 * (onda 22)
 *
 * Juiz único do que SocialGroupInteractionsService grava em
 * group_messages_new / group_message_reports e do papel que grava em
 * group_members_new. Os números e conjuntos não são inventados — são o
 * contrato vigente do banco, declarado nos triggers de hardening
 * (20260713090000) e nas CHECKs de criação (20260502112000):
 * - mensagem: conteúdo aparado com no mínimo 1 e no máximo 4000
 *   caracteres; tipo "system" é só do servidor (o trigger recusa);
 * - imagem: media_url https + MIME image/jpeg|png|webp obrigatórios;
 * - áudio: media_url https + MIME audio/mpeg|ogg|webm|mp4 +
 *   duração inteira de 1 a 600 segundos obrigatórios;
 * - metadata: objeto JSON (o trigger exige jsonb_typeof = 'object');
 * - denúncia: motivo aparado de 3 a 120 caracteres, detalhes até 2000
 *   (o serviço só julgava o piso de 3 — motivo gigante e detalhes
 *   gigantes só morriam no erro codificado do trigger, em inglês);
 * - papel de membro: admin | moderator | member (o tipo declarado do
 *   próprio serviço).
 * Sem este portão, quem chama o serviço direto gravava conteúdo
 * vazio/gigante, tipo de sistema, mídia sem o par exigido e denúncia
 * fora da faixa — tudo só morria no banco, com erro cru pro usuário.
 */

export const GROUP_MESSAGE_CONTENT_MAX_LENGTH = 4000;
export const GROUP_REPORT_REASON_MIN_LENGTH = 3;
export const GROUP_REPORT_REASON_MAX_LENGTH = 120;
export const GROUP_REPORT_DETAILS_MAX_LENGTH = 2000;
export const GROUP_AUDIO_DURATION_MIN_SECONDS = 1;
export const GROUP_AUDIO_DURATION_MAX_SECONDS = 600;

export const GROUP_MESSAGE_TYPES = [
  "text",
  "image",
  "audio",
  "poll",
] as const;

export type GroupMessageWriteType = (typeof GROUP_MESSAGE_TYPES)[number];

const GROUP_MESSAGE_TYPE_SET: ReadonlySet<string> = new Set(
  GROUP_MESSAGE_TYPES,
);

const GROUP_IMAGE_MIME_SET: ReadonlySet<string> = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const GROUP_AUDIO_MIME_SET: ReadonlySet<string> = new Set([
  "audio/mpeg",
  "audio/ogg",
  "audio/webm",
  "audio/mp4",
]);

const GROUP_MEMBER_ROLE_SET: ReadonlySet<string> = new Set([
  "admin",
  "moderator",
  "member",
]);

const GROUP_REPORT_STATUS_SET: ReadonlySet<string> = new Set([
  "reviewing",
  "resolved",
  "dismissed",
]);

export function assertValidInteractionId(
  raw: unknown,
  label: string,
): string {
  if (typeof raw !== "string" || raw.trim().length === 0) {
    throw new Error(`${label} é obrigatório.`);
  }
  return raw;
}

export function assertValidGroupMessageContent(raw: unknown): string {
  if (typeof raw !== "string") {
    throw new Error("Conteúdo da mensagem inválido.");
  }
  const content = raw.trim();
  if (content.length === 0) {
    throw new Error("Mensagem vazia");
  }
  if (content.length > GROUP_MESSAGE_CONTENT_MAX_LENGTH) {
    throw new Error(
      `Mensagem deve ter no máximo ${GROUP_MESSAGE_CONTENT_MAX_LENGTH} caracteres.`,
    );
  }
  return content;
}

export function assertValidGroupMessageType(
  raw: unknown,
): GroupMessageWriteType | undefined {
  if (raw === null || raw === undefined) return undefined;
  if (raw === "system") {
    throw new Error("Mensagens de sistema são só do servidor.");
  }
  if (typeof raw !== "string" || !GROUP_MESSAGE_TYPE_SET.has(raw)) {
    throw new Error("Tipo da mensagem inválido.");
  }
  return raw as GroupMessageWriteType;
}

export interface GroupMessageMediaInput {
  messageType?: string;
  mediaUrl?: string;
  mediaMimeType?: string;
  audioDurationSeconds?: number;
  metadata?: Record<string, unknown>;
}

export interface GroupMessageMediaJudged {
  mediaUrl?: string;
  mediaMimeType?: string;
  audioDurationSeconds?: number;
  metadata?: Record<string, unknown>;
}

export function sanitizeGroupMessageMedia(
  input: GroupMessageMediaInput,
  judgedType: GroupMessageWriteType | undefined,
): GroupMessageMediaJudged {
  const judged: GroupMessageMediaJudged = {};

  if (input.metadata !== undefined) {
    if (
      !input.metadata ||
      typeof input.metadata !== "object" ||
      Array.isArray(input.metadata)
    ) {
      throw new Error("Metadados da mensagem inválidos.");
    }
    judged.metadata = input.metadata;
  }

  if (judgedType === "image") {
    if (
      typeof input.mediaUrl !== "string" ||
      !input.mediaUrl.startsWith("https://")
    ) {
      throw new Error("Imagem da mensagem inválida.");
    }
    if (
      typeof input.mediaMimeType !== "string" ||
      !GROUP_IMAGE_MIME_SET.has(input.mediaMimeType)
    ) {
      throw new Error("Formato da imagem inválido.");
    }
    judged.mediaUrl = input.mediaUrl;
    judged.mediaMimeType = input.mediaMimeType;
    return judged;
  }

  if (judgedType === "audio") {
    if (
      typeof input.mediaUrl !== "string" ||
      !input.mediaUrl.startsWith("https://")
    ) {
      throw new Error("Áudio da mensagem inválido.");
    }
    if (
      typeof input.mediaMimeType !== "string" ||
      !GROUP_AUDIO_MIME_SET.has(input.mediaMimeType)
    ) {
      throw new Error("Formato do áudio inválido.");
    }
    if (
      typeof input.audioDurationSeconds !== "number" ||
      !Number.isInteger(input.audioDurationSeconds) ||
      input.audioDurationSeconds < GROUP_AUDIO_DURATION_MIN_SECONDS ||
      input.audioDurationSeconds > GROUP_AUDIO_DURATION_MAX_SECONDS
    ) {
      throw new Error("Duração do áudio inválida.");
    }
    judged.mediaUrl = input.mediaUrl;
    judged.mediaMimeType = input.mediaMimeType;
    judged.audioDurationSeconds = input.audioDurationSeconds;
    return judged;
  }

  // text/poll (ou sem tipo): mídia, se vier, é texto simples — sem
  // contrato de par no trigger; tipo errado recusa, valor passa.
  if (input.mediaUrl !== undefined) {
    if (typeof input.mediaUrl !== "string") {
      throw new Error("Mídia da mensagem inválida.");
    }
    judged.mediaUrl = input.mediaUrl;
  }
  if (input.mediaMimeType !== undefined) {
    if (typeof input.mediaMimeType !== "string") {
      throw new Error("Formato da mídia inválido.");
    }
    judged.mediaMimeType = input.mediaMimeType;
  }
  if (input.audioDurationSeconds !== undefined) {
    if (
      typeof input.audioDurationSeconds !== "number" ||
      !Number.isFinite(input.audioDurationSeconds)
    ) {
      throw new Error("Duração do áudio inválida.");
    }
    judged.audioDurationSeconds = input.audioDurationSeconds;
  }
  return judged;
}

export function assertValidGroupMemberRole(
  raw: unknown,
): "admin" | "moderator" | "member" {
  if (typeof raw !== "string" || !GROUP_MEMBER_ROLE_SET.has(raw)) {
    throw new Error("Papel do membro inválido.");
  }
  return raw as "admin" | "moderator" | "member";
}

export function assertValidGroupReportReason(raw: unknown): string {
  if (typeof raw !== "string") {
    throw new Error("Motivo da denuncia inválido.");
  }
  const reason = raw.trim();
  if (reason.length < GROUP_REPORT_REASON_MIN_LENGTH) {
    throw new Error("Motivo da denuncia muito curto");
  }
  if (reason.length > GROUP_REPORT_REASON_MAX_LENGTH) {
    throw new Error(
      `Motivo da denuncia deve ter no máximo ${GROUP_REPORT_REASON_MAX_LENGTH} caracteres.`,
    );
  }
  return reason;
}

export function sanitizeGroupReportDetails(
  raw: unknown,
): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "string") {
    throw new Error("Detalhes da denuncia inválidos.");
  }
  const details = raw.trim();
  if (details.length > GROUP_REPORT_DETAILS_MAX_LENGTH) {
    throw new Error(
      `Detalhes da denuncia devem ter no máximo ${GROUP_REPORT_DETAILS_MAX_LENGTH} caracteres.`,
    );
  }
  return details.length > 0 ? details : null;
}

export function assertValidGroupReportStatus(
  raw: unknown,
): "reviewing" | "resolved" | "dismissed" {
  if (typeof raw !== "string" || !GROUP_REPORT_STATUS_SET.has(raw)) {
    throw new Error("Status da denuncia inválido.");
  }
  return raw as "reviewing" | "resolved" | "dismissed";
}
