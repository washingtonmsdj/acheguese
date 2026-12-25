/**
 * Community Alerts - Schemas de validação Zod
 */

import { z } from "zod/v3";
import { uuidSchema } from "@/shared/validation/uuidSchema";
import { ALERT_RULES, ALERT_BLOCKED_TERMS_FRONTEND } from "../config/alertConfig";
import {
  ALERT_CATEGORY_VALUES,
  ALERT_REPORT_REASON_VALUES,
  ALERT_STARTED_APPROX_VALUES,
  type AlertCategory,
  type AlertReportReason,
  type AlertStartedApprox,
} from "../domain/types";

function normalizeForBlockedTermCheck(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function containsBlockedTerm(text: string): boolean {
  const normalized = normalizeForBlockedTermCheck(text);
  return ALERT_BLOCKED_TERMS_FRONTEND.some((term) =>
    normalized.includes(normalizeForBlockedTermCheck(term)),
  );
}

export const createAlertSchema = z
  .object({
    category: z.enum(ALERT_CATEGORY_VALUES as unknown as [AlertCategory, ...AlertCategory[]], {
      errorMap: () => ({ message: "Selecione uma categoria válida." }),
    }),

    location_id: uuidSchema("Localização inválida."),

    description: z
      .string()
      .trim()
      .min(
        ALERT_RULES.DESCRIPTION_MIN_LENGTH,
        `Descrição deve ter pelo menos ${ALERT_RULES.DESCRIPTION_MIN_LENGTH} caracteres.`
      )
      .max(
        ALERT_RULES.DESCRIPTION_MAX_LENGTH,
        `Descrição deve ter no máximo ${ALERT_RULES.DESCRIPTION_MAX_LENGTH} caracteres.`
      )
      .refine((val) => !containsBlockedTerm(val), "A descrição contém conteúdo não permitido neste recurso."),

    seen_personally: z.boolean(),

    started_at_approx: z.enum(ALERT_STARTED_APPROX_VALUES as unknown as [AlertStartedApprox, ...AlertStartedApprox[]], {
      errorMap: () => ({ message: "Selecione quando o evento começou." }),
    }),

    is_happening_now: z.boolean(),
    still_risky: z.boolean(),

    confirm_real: z.literal(true, {
      errorMap: () => ({ message: "Confirmação obrigatória." }),
    }),
    confirm_no_ops: z.literal(true, {
      errorMap: () => ({ message: "Confirmação obrigatória." }),
    }),
    confirm_consequences: z.literal(true, {
      errorMap: () => ({ message: "Confirmação obrigatória." }),
    }),
  })
  .refine((data) => !(data.is_happening_now === true && data.still_risky === false), {
    message: "Se o evento está acontecendo agora, ele ainda representa risco.",
    path: ["still_risky"],
  })
  .refine(
    (data) => !(data.seen_personally === false && data.is_happening_now === false && data.still_risky === false),
    {
      message: "Alerta sem valor informativo. Revise as respostas.",
      path: ["still_risky"],
    }
  );

export type CreateAlertFormData = z.infer<typeof createAlertSchema>;

export const updateAlertSchema = z.object({
  description: z
    .string()
    .trim()
    .min(ALERT_RULES.DESCRIPTION_MIN_LENGTH)
    .max(ALERT_RULES.DESCRIPTION_MAX_LENGTH)
    .refine((val) => !containsBlockedTerm(val), "Conteúdo não permitido.")
    .optional(),
  still_risky: z.boolean().optional(),
});

export type UpdateAlertFormData = z.infer<typeof updateAlertSchema>;

export const createAlertReportSchema = z.object({
  alert_id: uuidSchema("ID de alerta inválido."),
  reason: z.enum(ALERT_REPORT_REASON_VALUES as unknown as [AlertReportReason, ...AlertReportReason[]], {
    errorMap: () => ({ message: "Selecione um motivo." }),
  }),
});

export type CreateAlertReportFormData = z.infer<typeof createAlertReportSchema>;
