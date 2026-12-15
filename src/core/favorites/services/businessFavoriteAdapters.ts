import { supabase } from "@/integrations/supabase";
import { isValidUUID } from "@/shared/utils/validation";

export async function resolveBusinessDataIdFromProfile(
  businessProfileId: string,
): Promise<string | null> {
  if (!isValidUUID(businessProfileId)) return null;

  const { data, error } = await supabase
    .from("business_data")
    .select("id")
    .eq("profile_id", businessProfileId)
    .maybeSingle();

  if (error) throw error;
  return typeof data?.id === "string" ? data.id : null;
}

export async function resolveBusinessProfileIdsByDataIds(
  businessDataIds: string[],
): Promise<string[]> {
  const validIds = businessDataIds.filter((businessId) => isValidUUID(businessId));
  if (validIds.length === 0) return [];

  const { data: businesses, error: businessesError } = await supabase
    .from("business_data")
    .select("id, profile_id")
    .in("id", validIds);

  if (businessesError) throw businessesError;

  const profileIdByBusinessDataId = new Map(
    (businesses ?? [])
      .filter((row) => isValidUUID(row.id) && isValidUUID(row.profile_id))
      .map((row) => [row.id, row.profile_id]),
  );

  return validIds
    .map((businessDataId) => profileIdByBusinessDataId.get(businessDataId))
    .filter((profileId): profileId is string => Boolean(profileId));
}
