import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import type { SourceType } from "../constants";
import { profileService } from "@/core/profiles/services/ProfileService";
import { createLocationRepository } from "@/core/location/repositories/createLocationRepository";
import {
  resolveSourceBusinessDataSummary,
  resolveSourceBusinessId,
  resolveSourceLocationSummary,
  resolveSourcePlanCode,
  resolveSourceProfileSummary,
  type SourceBusinessDataSummary,
  type SourceLocationSummary,
  type SourceProfileSummary,
} from "./motoboySourceSummary";

// Summary contracts live in motoboySourceSummary.ts (single source,
// onda43/44); re-exported here so existing import paths keep working.
export type {
  SourceBusinessDataSummary,
  SourceLocationSummary,
  SourceProfileSummary,
} from "./motoboySourceSummary";

/**
 * Resolução da origem da entrega (empresa/perfil/território/plano).
 *
 * Erro de leitura nunca é ausência: `null`/`undefined` só com ausência
 * comprovada (consulta conclui sem linha). Falha propaga para o
 * consumidor falhar fechado — nunca "sem empresa/sem território/sem
 * plano" afirmado a partir de uma leitura que não aconteceu, e nunca
 * fallback para outra identidade quando a primeira leitura falhou.
 */
function requireId(value: string, label: string): string {
  const id = value.trim();
  if (!id) throw new Error(`${label} é obrigatório.`);
  return id;
}

export class MotoboySourceResolverService {
  static async resolveBusinessDataIdFromSource(
    sourceId: string,
  ): Promise<string | undefined> {
    sourceId = requireId(sourceId, "sourceId");
    const businessById = await this.getBusinessDataByBusinessId(sourceId);
    if (businessById?.id) return businessById.id;

    const businessByProfile = await this.getBusinessDataByProfileId(sourceId);
    if (businessByProfile?.id) return businessByProfile.id;

    const { data: gastronomyById, error: gastronomyByIdError } = await supabase
      .from("gastronomy_profiles")
      .select("business_id")
      .eq("id", sourceId)
      .maybeSingle();
    if (gastronomyByIdError) {
      logger.error("MotoboySourceResolverService.resolveBusinessDataIdFromSource.gastronomyById", gastronomyByIdError as Error);
      throw gastronomyByIdError;
    }
    const gastronomyBusinessId = resolveSourceBusinessId(gastronomyById);
    if (gastronomyBusinessId) return gastronomyBusinessId;

    return undefined;
  }

  static async resolvePlanTier(
    sourceType: SourceType,
    sourceId: string,
  ): Promise<string | undefined> {
    if (sourceType !== "business" && sourceType !== "gastronomy") {
      return undefined;
    }

    const businessDataId = await this.resolveBusinessDataIdFromSource(sourceId);
    if (!businessDataId) {
      return undefined;
    }

    const { data: currentPlan, error: currentPlanError } = await supabase
      .from("user_subscriptions")
      .select("plan_code")
      .eq("business_id", businessDataId)
      .eq("subscription_scope", "business")
      .in("status_v2", ["active", "trialing"])
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (currentPlanError) {
      logger.error("MotoboySourceResolverService.resolvePlanTier.userSubscriptions", currentPlanError as Error);
      throw currentPlanError;
    }
    if (!currentPlan) return undefined;
    const planCode = resolveSourcePlanCode(currentPlan);
    if (!planCode) {
      throw new Error(
        `Assinatura ativa da empresa ${businessDataId} sem plan_code comprovado.`,
      );
    }
    return planCode;
  }

  static async resolveLocationIdFromSource(
    sourceId: string,
  ): Promise<string | undefined> {
    const profile = await this.getProfileSummaryById(sourceId);
    if (profile?.location_id) {
      return profile.location_id;
    }

    const businessDataId = await this.resolveBusinessDataIdFromSource(sourceId);
    if (!businessDataId) {
      return undefined;
    }

    const businessData = await this.getBusinessDataByBusinessId(businessDataId);
    if (!businessData) {
      throw new Error(
        `Empresa ${businessDataId} resolvida da origem não foi encontrada.`,
      );
    }
    return businessData.location_id ?? undefined;
  }

  static async getProfileSummaryById(
    sourceId: string,
  ): Promise<SourceProfileSummary | null> {
    sourceId = requireId(sourceId, "sourceId");
    try {
      const profile = await profileService.getProfileById(sourceId);
      return resolveSourceProfileSummary(profile, sourceId);
    } catch (error) {
      logger.error("MotoboySourceResolverService.getProfileSummaryById", error as Error);
      throw error;
    }
  }

  static async getBusinessDataFromSource(
    sourceId: string,
  ): Promise<SourceBusinessDataSummary | null> {
    sourceId = requireId(sourceId, "sourceId");
    const byBusinessId = await this.getBusinessDataByBusinessId(sourceId);
    if (byBusinessId) return byBusinessId;

    const byProfileId = await this.getBusinessDataByProfileId(sourceId);
    if (byProfileId) return byProfileId;

    const { data: byGastronomyProfileId, error: byGastronomyProfileIdError } = await supabase
      .from("gastronomy_profiles")
      .select("business_id")
      .eq("id", sourceId)
      .maybeSingle();

    if (byGastronomyProfileIdError) {
      logger.error("MotoboySourceResolverService.getBusinessDataFromSource.gastronomyProfile", byGastronomyProfileIdError as Error);
      throw byGastronomyProfileIdError;
    }

    const gastronomyBusinessId =
      resolveSourceBusinessId(byGastronomyProfileId);
    if (!gastronomyBusinessId) {
      return null;
    }

    const linked = await this.getBusinessDataByBusinessId(
      gastronomyBusinessId,
    );
    if (!linked) {
      throw new Error(
        `Empresa ${gastronomyBusinessId} vinculada ao perfil gastronomy não foi encontrada.`,
      );
    }
    return linked;
  }

  static async getLocationSummaryById(
    locationId: string,
  ): Promise<SourceLocationSummary | null> {
    locationId = requireId(locationId, "locationId");
    // Leitura de `locations` pertence ao owner core/location (SSOT,
    // projecao enxuta LOCATION_COLUMNS): delegar em vez de ler a
    // tabela direto. Ausente = null; erro de leitura lanca
    // (LocationError) em vez de virar null indistinguivel de
    // "location nao existe" -- quem chama decide degradar. O resumo
    // continua saindo pela barreira fail-closed de identidade/campos
    // (onda43/44); metadata ausente chega normalizada p/ {} pelo
    // owner (antes null), equivalente p/ o extrator de coordenadas.
    const location = await createLocationRepository().findById(locationId);
    const summary = resolveSourceLocationSummary(location, locationId);
    if (location && !summary) {
      // Linha presente mas de outra identidade não é ausência (304B).
      throw new Error(
        `Localização ${locationId} retornou linha divergente ou sem identidade comprovada.`,
      );
    }
    return summary;
  }

  private static async getBusinessDataByBusinessId(
    businessId: string,
  ): Promise<SourceBusinessDataSummary | null> {
    const { data, error } = await supabase
      .from("business_data")
      .select("id, profile_id, business_name, location_id, business_city")
      .eq("id", businessId)
      .maybeSingle();

    if (error) {
      logger.error("MotoboySourceResolverService.getBusinessDataByBusinessId", error as Error);
      throw error;
    }

    return resolveSourceBusinessDataSummary(data, { id: businessId });
  }

  private static async getBusinessDataByProfileId(
    profileId: string,
  ): Promise<SourceBusinessDataSummary | null> {
    const { data, error } = await supabase
      .from("business_data")
      .select("id, profile_id, business_name, location_id, business_city")
      .eq("profile_id", profileId)
      .maybeSingle();

    if (error) {
      logger.error("MotoboySourceResolverService.getBusinessDataByProfileId", error as Error);
      throw error;
    }

    return resolveSourceBusinessDataSummary(data, { profileId });
  }
}




