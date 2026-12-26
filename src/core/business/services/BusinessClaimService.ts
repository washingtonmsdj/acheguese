import { supabase } from "@/integrations/supabase";
import { SessionService } from "@/core/session/services/SessionService";
import { logger } from "@/shared/utils/logger";

export interface BusinessClaimRequest {
  businessId: string;
  message?: string;
  /**
   * Referencias publicas verificaveis usadas na revisao humana.
   * Nao e upload de documento sensivel e nao concede autoridade automaticamente.
   */
  officialEvidenceUrls?: string[];
}

export interface BusinessClaimRequestResult {
  id: string;
  status: "pendente" | "aprovada" | "rejeitada";
  created: boolean;
}

type BusinessClaimDocument = {
  kind: "official_source_url";
  url: string;
};

function normalizeOfficialEvidenceUrls(
  values: string[] | undefined,
): BusinessClaimDocument[] {
  const documents: BusinessClaimDocument[] = [];
  const seen = new Set<string>();

  for (const raw of values ?? []) {
    const value = raw.trim();
    if (!value) continue;
    if (value.length > 1200) {
      throw new Error("Uma referencia oficial excede o tamanho permitido.");
    }

    let parsed: URL;
    try {
      parsed = new URL(value);
    } catch {
      throw new Error("Informe uma URL oficial valida.");
    }

    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new Error("A referencia oficial deve usar http ou https.");
    }
    // Evidencia e referencia publica de revisao humana: credencial
    // embutida (usuario:senha@host) nunca pode ser gravada no claim.
    if (parsed.username || parsed.password) {
      throw new Error(
        "A referencia oficial nao pode conter credencial embutida.",
      );
    }

    // Dedupe depois de normalizar: "https://exemplo.com" e
    // "https://exemplo.com/" sao a mesma referencia e contam uma vez
    // para o teto de 5.
    const url = parsed.toString();
    if (seen.has(url)) continue;
    seen.add(url);
    documents.push({ kind: "official_source_url", url });
  }

  if (documents.length > 5) {
    throw new Error("Envie no maximo 5 referencias oficiais.");
  }
  return documents;
}

export const BusinessClaimService = {
  /**
   * A empresa ainda não tem responsável? Lê só a projeção pública; quem
   * decide se o pedido entra continua sendo a regra do banco.
   */
  async isClaimable(businessId: string): Promise<boolean> {
    const { data, error } = await supabase
      .from("public_business_search")
      .select("is_claimable")
      .eq("id", businessId)
      .maybeSingle();
    if (error) {
      logger.error("[BusinessClaimService] Failed to read claimability:", error);
      throw new Error("Nao foi possivel consultar o responsavel da empresa.");
    }
    return data?.is_claimable === true;
  },

  async requestClaim(
    input: BusinessClaimRequest,
  ): Promise<BusinessClaimRequestResult> {
    // Contrato broker (onda 16): limite rejeita, nunca trunca em silencio —
    // a mensagem gravada tem de ser a que o solicitante escreveu.
    const businessId = input.businessId?.trim();
    if (!businessId) {
      throw new Error("Informe a empresa a reivindicar.");
    }
    const trimmedMessage = input.message?.trim() ?? "";
    if (trimmedMessage.length > 1000) {
      throw new Error("A mensagem deve ter no maximo 1000 caracteres.");
    }

    const documents = normalizeOfficialEvidenceUrls(input.officialEvidenceUrls);

    const user = await SessionService.getCurrentUser();
    if (!user) {
      throw new Error("Entre na sua conta para solicitar a administracao.");
    }

    const message = trimmedMessage || null;

    const existing = await supabase
      .from("business_claims")
      .select("id,status")
      .eq("business_id", businessId)
      .eq("user_id", user.id)
      .eq("status", "pendente")
      .maybeSingle();

    if (existing.error) {
      logger.error(
        "[BusinessClaimService] Failed to inspect pending claim:",
        existing.error,
      );
      throw new Error("Nao foi possivel verificar a reivindicacao.");
    }

    if (existing.data) {
      if (message || documents.length > 0) {
        const updated = await supabase
          .from("business_claims")
          .update({
            ...(message ? { mensagem: message } : {}),
            ...(documents.length > 0 ? { documents } : {}),
          })
          .eq("id", existing.data.id)
          .eq("user_id", user.id)
          .eq("status", "pendente")
          .select("id");

        if (updated.error) {
          logger.error(
            "[BusinessClaimService] Failed to update pending claim evidence:",
            updated.error,
          );
          throw new Error(
            "Nao foi possivel atualizar a comprovacao da reivindicacao.",
          );
        }
        if (!updated.data?.length) {
          throw new Error(
            "Reivindicacao nao encontrada, ja analisada ou sem permissao.",
          );
        }
      }

      return {
        id: existing.data.id,
        status:
          existing.data.status as BusinessClaimRequestResult["status"],
        created: false,
      };
    }

    const created = await supabase
      .from("business_claims")
      .insert({
        business_id: businessId,
        user_id: user.id,
        claimer_id: user.id,
        mensagem: message,
        status: "pendente",
        documents,
      })
      .select("id,status")
      .single();

    if (created.error || !created.data) {
      logger.error(
        "[BusinessClaimService] Failed to create claim:",
        created.error,
      );
      throw new Error(
        created.error?.message.includes("row-level security")
          ? "Este perfil nao esta disponivel para reivindicacao."
          : "Nao foi possivel enviar a reivindicacao.",
      );
    }

    return {
      id: created.data.id,
      status: created.data.status as BusinessClaimRequestResult["status"],
      created: true,
    };
  },
};
