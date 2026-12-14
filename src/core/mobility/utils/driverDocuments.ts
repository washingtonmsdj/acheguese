/**
 * Contrato puro dos documentos do motorista/motoboy (foto da CNH e do CRLV).
 *
 * O upload em si e brokerado pela Edge Function `driver-document-upload`
 * (service_role), porque o bucket `verification-documents` segue sem
 * politicas de navegador (decisao G5). Este modulo so valida o arquivo no
 * cliente e monta/confere as referencias canonicas
 * `storage://verification-documents/<profile_id>/<kind>_<id>.<ext>` que o
 * agregado de verificacao e o portao da onda 3 leem.
 */

import type { VerificationStatus } from "@/core/verification/types";

export const DRIVER_DOCUMENT_KINDS = ["cnh", "crlv"] as const;

export type DriverDocumentKind = (typeof DRIVER_DOCUMENT_KINDS)[number];

export const DRIVER_DOCUMENT_LABELS: Record<DriverDocumentKind, string> = {
  cnh: "Foto da CNH",
  crlv: "Foto do CRLV (documento do veículo)",
};

/** Mesmo teto do bucket `verification-documents` (file_size_limit). */
export const DRIVER_DOCUMENT_MAX_BYTES = 5 * 1024 * 1024;

export const DRIVER_DOCUMENT_ACCEPTED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
] as const;

export type DriverDocumentImageFormat = "jpeg" | "png";

export interface DriverDocumentFileCandidate {
  size: number;
  declaredType: string;
  /** Primeiros bytes do arquivo (magic bytes); 16 bastam. */
  header: Uint8Array;
}

export type DriverDocumentValidation =
  | {
      ok: true;
      format: DriverDocumentImageFormat;
      mimeType: (typeof DRIVER_DOCUMENT_ACCEPTED_MIME_TYPES)[number];
      extension: "jpg" | "png";
    }
  | { ok: false; error: string };

const JPEG_MAGIC = [0xff, 0xd8, 0xff];
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function startsWith(bytes: Uint8Array, magic: number[]): boolean {
  if (bytes.length < magic.length) return false;
  return magic.every((byte, index) => bytes[index] === byte);
}

/** Formato real do arquivo pelos magic bytes — nunca pelo nome/tipo declarado. */
export function detectDriverDocumentImageFormat(
  header: Uint8Array,
): DriverDocumentImageFormat | null {
  if (startsWith(header, JPEG_MAGIC)) return "jpeg";
  if (startsWith(header, PNG_MAGIC)) return "png";
  return null;
}

/**
 * Le os primeiros bytes do arquivo pra conferir os magic bytes. So deve
 * ser chamado depois da checagem de tamanho (o chamador garante o teto
 * antes de materializar o arquivo na memoria).
 */
export async function readDriverDocumentHeader(
  file: File,
): Promise<Uint8Array> {
  // FileReader e o padrao do projeto pra ler arquivo no navegador
  // (Blob.arrayBuffer nao existe em todo ambiente de teste/jsdom).
  const buffer = await new Promise<ArrayBuffer>((resolvePromise, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolvePromise(reader.result as ArrayBuffer);
    reader.onerror = () =>
      reject(reader.error ?? new Error("Falha ao ler o arquivo"));
    reader.readAsArrayBuffer(file);
  });
  return new Uint8Array(buffer).subarray(0, 16);
}

/** Tamanho fora da faixa dispensa a leitura dos bytes (erro vem do validador). */
export function driverDocumentSizeOutOfRange(size: number): boolean {
  return size <= 0 || size > DRIVER_DOCUMENT_MAX_BYTES;
}

export function validateDriverDocumentFile(
  candidate: DriverDocumentFileCandidate,
): DriverDocumentValidation {
  if (!candidate || candidate.size <= 0) {
    return { ok: false, error: "Selecione a foto do documento." };
  }
  if (candidate.size > DRIVER_DOCUMENT_MAX_BYTES) {
    return { ok: false, error: "A foto deve ter no máximo 5 MB." };
  }

  const format = detectDriverDocumentImageFormat(candidate.header);
  if (!format) {
    return {
      ok: false,
      error: "A foto deve ser uma imagem JPG ou PNG válida.",
    };
  }

  const expectedMime = format === "jpeg" ? "image/jpeg" : "image/png";
  if (candidate.declaredType && candidate.declaredType !== expectedMime) {
    return {
      ok: false,
      error: "O tipo do arquivo não corresponde ao conteúdo da foto.",
    };
  }

  return {
    ok: true,
    format,
    mimeType: expectedMime,
    extension: format === "jpeg" ? "jpg" : "png",
  };
}

const DRIVER_DOCUMENT_REFERENCE_PATTERN =
  /^storage:\/\/verification-documents\/([0-9a-f-]{36})\/(cnh|crlv)_[A-Za-z0-9-]+\.(jpg|png)$/i;

/** A referencia devolvida pelo broker precisa ser do proprio perfil e do tipo certo. */
export function isDriverDocumentReferenceForProfile(
  reference: unknown,
  profileId: string,
  kind: DriverDocumentKind,
): reference is string {
  if (typeof reference !== "string") return false;
  const match = DRIVER_DOCUMENT_REFERENCE_PATTERN.exec(reference.trim());
  if (!match) return false;
  return (
    match[1].toLowerCase() === profileId.toLowerCase() && match[2] === kind
  );
}

/**
 * O agregado canonico guarda UM documento por verificacao (a CNH, que o
 * portao da onda 3 confere em `document_url`). A referencia do CRLV viaja
 * nas notas, em linha estruturada, pro admin conferir os dois anexos.
 */
export function buildDriverDocumentVerificationNotes(
  crlvReference: string,
): string {
  return `crlv: ${crlvReference}`;
}

export function parseDriverDocumentVerificationNotes(
  notes: string | null | undefined,
): { crlvReference: string | null } {
  if (!notes) return { crlvReference: null };
  const match = /(?:^|\n)crlv:\s*(storage:\/\/verification-documents\/\S+)/i.exec(
    notes,
  );
  return { crlvReference: match ? match[1] : null };
}

export type DriverDocumentResubmissionState =
  | "none"
  | "pending"
  | "approved"
  | "rejected"
  | "revoked";

export interface DriverDocumentResubmissionView {
  state: DriverDocumentResubmissionState;
  canResubmit: boolean;
}

/**
 * Visao do reenvio de documentos (motoboy onda 5): a RPC de reenvio so
 * troca o documento sobre `rejected`/`revoked` (ou sem linha); sobre
 * `pending`/`approved` ela devolve a linha existente sem trocar nada —
 * entao o reenvio impossivel e recusado ANTES de qualquer upload.
 * (Restaurado pela frente tipos-37: o servico importava este helper e
 * a integracao o perdeu — TS2305.)
 */
export function resolveDriverDocumentResubmissionView(
  current: { status: VerificationStatus } | null | undefined,
): DriverDocumentResubmissionView {
  if (!current) return { state: "none", canResubmit: true };
  switch (current.status) {
    case "rejected":
      return { state: "rejected", canResubmit: true };
    case "revoked":
      return { state: "revoked", canResubmit: true };
    case "approved":
      return { state: "approved", canResubmit: false };
    default:
      return { state: "pending", canResubmit: false };
  }
}
