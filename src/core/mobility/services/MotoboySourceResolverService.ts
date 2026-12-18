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

export class MotoboySourceResolverService {
  static async resolveBusinessDataIdFromSource(
    sourceId: string,
  ): Promise<string | undefined> {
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
      logger.warn("MotoboySourceResolverService.resolveBusinessDataIdFromSource.gastronomyById", gastronomyByIdError);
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
      logger.warn("MotoboySourceResolverService.resolvePlanTier.userSubscriptions", currentPlanError);
    } else {
      const planCode = resolveSourcePlanCode(currentPlan);
      if (planCode) return planCode;
    }

    return undefined;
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
    return businessData?.location_id ?? undefined;
  }

  static async getProfileSummaryById(
    sourceId: string,
  ): Promise<SourceProfileSummary | null> {
    try {
      const profile = await profileService.getProfileById(sourceId);
      return resolveSourceProfileSummary(profile, sourceId);
    } catch (error) {
      logger.warn("MotoboySourceResolverService.getProfileSummaryById", error);
      return null;
    }
  }

  static async getBusinessDataFromSource(
    sourceId: string,
  ): Promise<SourceBusinessDataSummary | null> {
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
      logger.warn("MotoboySourceResolverService.getBusinessDataFromSource.gastronomyProfile", byGastronomyProfileIdError);
      return null;
    }

    const gastronomyBusinessId =
      resolveSourceBusinessId(byGastronomyProfileId);
    if (!gastronomyBusinessId) {
      return null;
    }

    return this.getBusinessDataByBusinessId(gastronomyBusinessId);
  }

  static async getLocationSummaryById(
    locationId: string,
  ): Promise<SourceLocationSummary | null> {
    // Leitura de `locations` pertence ao owner core/location (SSOT,
    // projecao enxuta LOCATION_COLUMNS): delegar em vez de ler a
    // tabela direto. Ausente = null; erro de leitura lanca
    // (LocationError) em vez de virar null indistinguivel de
    // "location nao existe" -- quem chama decide degradar. O resumo
    // continua saindo pela barreira fail-closed de identidade/campos
    // (onda43/44); metadata ausente chega normalizada p/ {} pelo
    // owner (antes null), equivalente p/ o extrator de coordenadas.
    const location = await createLocationRepository().findById(locationId);
    return resolveSourceLocationSummary(location, locationId);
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
      logger.warn("MotoboySourceResolverService.getBusinessDataByBusinessId", error);
      return null;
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
      logger.warn("MotoboySourceResolverService.getBusinessDataByProfileId", error);
      return null;
    }

    return resolveSourceBusinessDataSummary(data, { profileId });
  }
}




