/**
 * Privacy service SSOT for privacy and LGPD operations.
 *
 * Centralizes DPO requests. User data export has a single executor in
 * PrivacySettingsService (session-bound, deduplicated, ack-validated);
 * do not add a second export path here.
 * Sensitive operations run through Edge Functions/RPC brokers; browser code
 * never writes privacy ledgers directly.
 */

import {
  resolveSupabaseFunctionErrorMessage,
  supabase,
} from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";

export type DPORequestType =
  | "access"
  | "correction"
  | "anonymization"
  | "portability"
  | "deletion"
  | "information"
  | "consent_revocation"
  | "automated_decision"
  | "violation_report"
  | "other";

export interface CreateDPORequestParams {
  requesterName: string;
  requesterEmail: string;
  subject: string;
  requestType: DPORequestType;
  message: string;
  honeypot: string;
  turnstileToken: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export class PrivacyService {
  /**
   * Registers a data-subject/DPO request through the public anti-abuse broker.
   * The broker derives authenticated identity server-side when a real session
   * exists and never trusts a user id supplied by browser code.
   */
  static async createDPORequest(params: CreateDPORequestParams): Promise<void> {
    const { data, error } = await supabase.functions.invoke("submit-dpo-request", {
      body: {
        requesterName: params.requesterName,
        requesterEmail: params.requesterEmail,
        requestType: params.requestType,
        subject: params.subject,
        message: params.message,
        honeypot: params.honeypot,
        turnstileToken: params.turnstileToken,
      },
    });

    if (error) {
      const message =
        (await resolveSupabaseFunctionErrorMessage(error)) ??
        "Não foi possível registrar sua solicitação de privacidade.";
      logger.error("[PrivacyService] Error registering DPO request", { message });
      throw new Error(message);
    }

    if (!isRecord(data) || typeof data.status !== "string") {
      throw new Error("Resposta inválida do canal de privacidade.");
    }

    if (data.status === "turnstile_failed") {
      throw new Error("Não foi possível validar a proteção anti-spam. Tente novamente.");
    }

    if (data.status !== "registered") {
      throw new Error("Não foi possível registrar sua solicitação de privacidade.");
    }

    logger.info("[PrivacyService] Solicitação DPO registrada", {
      requestType: params.requestType,
    });
  }
}
