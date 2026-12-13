import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import type { CreateAlertReportPayload } from "../domain/types";
import {
  assertValidAlertReportId,
  assertValidAlertReportReason,
} from "../alertReportWriteGate";

class AlertModerationServiceClass {
  async reportAlert(payload: CreateAlertReportPayload): Promise<boolean> {
    try {
      // Onda 23: portão de escrita — forma julgada no app antes do
      // insert (id UUID, motivo do conjunto fechado); dado sujo cai
      // no catch e volta false sem chamar o insert. A elegibilidade
      // segue no banco (comentário abaixo).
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
      return false;
    }
  }
}

export const alertModerationService = new AlertModerationServiceClass();
