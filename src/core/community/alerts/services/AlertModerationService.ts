import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import type { CreateAlertReportPayload } from "../domain/types";
import {
  assertValidAlertReportId,
  assertValidAlertReportReason,
} from "../alertReportWriteGate";

class AlertModerationServiceClass {
  /**
   * Desfechos honestos (onda 291B): `true` = denúncia gravada;
   * `false` = já existia denúncia deste usuário para o alerta
   * (23505, idempotente); qualquer outro erro — payload inválido,
   * rede, RLS — rejeita. Erro nunca vira `false` silencioso.
   */
  async reportAlert(payload: CreateAlertReportPayload): Promise<boolean> {
    try {
      // Portão de escrita — forma julgada no app antes do insert
      // (id UUID, motivo do conjunto fechado); dado sujo rejeita sem
      // chamar o insert. A elegibilidade segue no banco (abaixo).
      const alertId = assertValidAlertReportId(payload.alert_id);
      const reason = assertValidAlertReportReason(payload.reason);
      // The database derives reporter identity, validates local eligibility,
      // applies anti-flood limits and writes the audit row atomically.
      const { error } = await supabase
        .from("community_alert_reports")
        .insert({
          alert_id: alertId,
          reason,
        } as never);

      if (error) {
        if (error.code === "23505") return false;
        throw error;
      }

      return true;
    } catch (error) {
      logger.error("AlertModerationService.reportAlert", error);
      throw error;
    }
  }
}

export const alertModerationService = new AlertModerationServiceClass();
