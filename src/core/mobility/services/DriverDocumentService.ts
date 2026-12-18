/**
 * Envio dos documentos do motorista/motoboy (foto da CNH e do CRLV).
 *
 * O navegador nunca escreve direto no bucket `verification-documents`
 * (sem politicas de navegador desde a decisao G5): cada foto vai pra Edge
 * Function broker `driver-document-upload`, que valida dono/conteudo e
 * grava com service_role no contrato canonico
 * `storage://verification-documents/<profile_id>/...`.
 *
 * Depois dos dois uploads, a solicitacao de verificacao `document` e
 * aberta no agregado canonico com a CNH em `document_url` (o anexo que o
 * portao de aprovacao da onda 3 confere) e a referencia do CRLV nas notas.
 */
import { supabase } from "@/integrations/supabase";
import { VerificationService } from "@/core/verification/services/VerificationService";
import type {
  Verification,
  VerificationRequestResult,
} from "@/core/verification/types";
import { trackError } from "@/shared/utils/errorTracking";
import {
  buildDriverDocumentVerificationNotes,
  driverDocumentSizeOutOfRange,
  isDriverDocumentReferenceForProfile,
  readDriverDocumentHeader,
  resolveDriverDocumentResubmissionView,
  validateDriverDocumentFile,
  type DriverDocumentKind,
} from "@/core/mobility/utils/driverDocuments";

export interface DriverDocumentFiles {
  cnhFile: File;
  crlvFile: File;
}

export interface DriverDocumentSubmission {
  cnhReference: string;
  crlvReference: string;
  verification: VerificationRequestResult;
}

interface DriverDocumentUploadResponse {
  document?: {
    reference?: unknown;
    kind?: unknown;
  };
  error?: unknown;
}

function reportFailure(
  action: string,
  error: unknown,
  metadata?: Record<string, unknown>,
): void {
  trackError(error instanceof Error ? error : new Error(String(error)), {
    component: "DriverDocumentService",
    action,
    metadata,
  });
}

function assertDriverProfileId(profileId: string): string {
  const normalized = typeof profileId === "string" ? profileId.trim() : "";
  if (!normalized) {
    throw new Error("Perfil do motorista não identificado. Tente novamente.");
  }
  return normalized;
}

/**
 * Sucesso só é provado quando a solicitação aberta é a deste perfil, do
 * tipo `document` e está `pending` (aguardando revisão). Linha existente
 * `approved`/`rejected`, verificação de outro perfil ou resposta
 * malformada não provam que os documentos enviados entraram em análise —
 * aceitá-las afirmava "aguarde a validação" sem nada para validar.
 */
function assertVerificationOpened(
  verification: VerificationRequestResult,
  profileId: string,
): VerificationRequestResult {
  const candidate = verification as unknown;
  const record =
    candidate && typeof candidate === "object" && !Array.isArray(candidate)
      ? (candidate as Record<string, unknown>)
      : null;
  const submittedAt =
    typeof record?.submitted_at === "string"
      ? new Date(record.submitted_at)
      : null;
  const proven =
    record !== null &&
    typeof record.id === "string" &&
    record.id.trim().length > 0 &&
    typeof record.profile_id === "string" &&
    record.profile_id.trim().toLowerCase() === profileId.toLowerCase() &&
    record.verification_type === "document" &&
    record.status === "pending" &&
    submittedAt !== null &&
    !Number.isNaN(submittedAt.getTime());
  if (!proven) {
    const invalid = new Error("Invalid driver document verification response");
    reportFailure("submitDriverDocuments", invalid, { profileId });
    throw new Error(
      "Resposta inválida ao abrir a verificação dos documentos. Tente novamente.",
    );
  }
  return verification;
}

async function assertValidDriverDocument(file: File): Promise<void> {
  // Tamanho primeiro: arquivo fora da faixa nem e lido pra memoria.
  const header = driverDocumentSizeOutOfRange(file.size)
    ? new Uint8Array(0)
    : await readDriverDocumentHeader(file);
  const validation = validateDriverDocumentFile({
    size: file.size,
    declaredType: file.type,
    header,
  });
  if (validation.ok === false) {
    throw new Error(validation.error);
  }
}

export class DriverDocumentService {
  static async uploadDriverDocument(
    profileId: string,
    kind: DriverDocumentKind,
    file: File,
  ): Promise<string> {
    profileId = assertDriverProfileId(profileId);
    await assertValidDriverDocument(file);

    const formData = new FormData();
    formData.set("profileId", profileId);
    formData.set("kind", kind);
    formData.set("file", file);

    const { data, error } = await supabase.functions.invoke(
      "driver-document-upload",
      { body: formData },
    );

    if (error) {
      reportFailure("uploadDriverDocument", error, { profileId, kind });
      throw new Error(
        "Não foi possível enviar a foto do documento. Tente novamente.",
      );
    }

    const response = (data ?? {}) as DriverDocumentUploadResponse;
    const reference = response.document?.reference;
    if (
      response.document?.kind !== kind ||
      !isDriverDocumentReferenceForProfile(reference, profileId, kind)
    ) {
      const invalid = new Error("Invalid driver document upload response");
      reportFailure("uploadDriverDocument", invalid, { profileId, kind });
      throw new Error(
        "Resposta inválida ao enviar a foto do documento. Tente novamente.",
      );
    }

    return reference;
  }

  static async submitDriverDocuments(
    profileId: string,
    files: DriverDocumentFiles,
  ): Promise<DriverDocumentSubmission> {
    profileId = assertDriverProfileId(profileId);
    // Valida os dois arquivos antes de qualquer upload: formulario nao
    // abre solicitacao de verificacao pela metade.
    await assertValidDriverDocument(files.cnhFile);
    await assertValidDriverDocument(files.crlvFile);

    const cnhReference = await this.uploadDriverDocument(
      profileId,
      "cnh",
      files.cnhFile,
    );
    const crlvReference = await this.uploadDriverDocument(
      profileId,
      "crlv",
      files.crlvFile,
    );

    const verification = await VerificationService.createVerificationRequest({
      profile_id: profileId,
      verification_type: "document",
      document_url: cnhReference,
      document_type: "cnh",
      notes: buildDriverDocumentVerificationNotes(crlvReference),
    });

    return {
      cnhReference,
      crlvReference,
      verification: assertVerificationOpened(verification, profileId),
    };
  }

  /** Verificacao `document` atual do perfil (a que a tela de reenvio le). */
  static async getDriverDocumentVerification(
    profileId: string,
  ): Promise<Verification | null> {
    return VerificationService.getVerification(profileId, "document");
  }

  /**
   * Reenvio de documentos (motoboy onda 5): perfil ja existente cuja
   * solicitacao falhou no cadastro, foi recusada ou foi revogada.
   *
   * A RPC so reenvia de verdade sobre `rejected`/`revoked` (ou sem
   * linha); sobre `pending`/`approved` ela devolve a linha existente sem
   * trocar o documento. Pra nao subir fotos que ninguem veria, o estado
   * e conferido ANTES de qualquer upload e o reenvio impossivel e
   * recusado com o motivo em PT.
   */
  static async resubmitDriverDocuments(
    profileId: string,
    files: DriverDocumentFiles,
  ): Promise<DriverDocumentSubmission> {
    const current = await this.getDriverDocumentVerification(profileId);
    const view = resolveDriverDocumentResubmissionView(current);
    if (!view.canResubmit) {
      throw new Error(
        view.state === "approved"
          ? "Seus documentos já foram verificados. Não é preciso reenviar."
          : "Seus documentos já estão em análise. Aguarde a revisão da equipe antes de reenviar.",
      );
    }

    return this.submitDriverDocuments(profileId, files);
  }
}
