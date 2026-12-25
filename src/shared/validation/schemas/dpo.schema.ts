import { z } from "zod/v3";

export const DPO_REQUEST_TYPES = [
  "access",
  "correction",
  "anonymization",
  "portability",
  "deletion",
  "information",
  "consent_revocation",
  "automated_decision",
  "violation_report",
  "other",
] as const;

// SSOT dos limites: o broker (supabase/functions/_shared/dpoRequestIntake.ts)
// apara as bordas ANTES de medir mínimo/máximo. O cliente precisa medir o
// mesmo valor aparado — medir antes do trim deixava campo só de espaços
// passar no formulário e morrer como invalid_payload genérico no servidor,
// sem erro de campo para o titular corrigir. Tetos espelham o broker
// (nome segue mais restrito aqui: 100 < 120 do servidor).
export const DPOContactSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Nome deve ter no minimo 2 caracteres.")
    .max(100, "Nome deve ter no maximo 100 caracteres."),
  email: z
    .string()
    .trim()
    .min(1, "Email e obrigatorio.")
    .max(255, "Email deve ter no maximo 255 caracteres.")
    .email("Email invalido."),
  requestType: z.enum(DPO_REQUEST_TYPES, {
    required_error: "Selecione o tipo de solicitacao.",
  }),
  subject: z
    .string()
    .trim()
    .min(3, "Assunto deve ter no minimo 3 caracteres.")
    .max(200, "Assunto deve ter no maximo 200 caracteres."),
  message: z
    .string()
    .trim()
    .min(10, "Mensagem deve ter no minimo 10 caracteres.")
    .max(5000, "Mensagem deve ter no maximo 5000 caracteres."),
});

export type DPOContactInput = z.infer<typeof DPOContactSchema>;
