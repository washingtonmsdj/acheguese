import { useQuery } from "@tanstack/react-query";
import { useIsAdmin } from "@/core/auth/hooks/useIsAdmin";
import { useSessionContext } from "@/core/session";
import { isDevAuthBypassEnabled } from "@/core/session/dev/devAuthBypass";
import { DEV_DRIVER_DATA } from "@/core/mobility/dev/devDriverMocks";
import type { DriverDataRecord } from "@/core/mobility/types/DriverDataRecord";
import { DriverAvailabilityService } from "@/core/mobility/services/DriverAvailabilityService";
import { MobilityRpcService } from "@/core/mobility/services/MobilityRpcService";
import { resolveDriverDataRecord } from "@/core/mobility/services/driverDataRecord";

interface UseDriverProfileIdentityOptions {
  allowAdminBootstrap?: boolean;
  enabled?: boolean;
  queryKey?: readonly unknown[];
  queryScope?: string;
}

async function withCanonicalAvailability(
  driverData: DriverDataRecord | null,
): Promise<DriverDataRecord | null> {
  if (!driverData?.profile_id) {
    return driverData;
  }

  const availability = await DriverAvailabilityService.getStatus(
    driverData.profile_id,
  );

  return {
    ...driverData,
    is_online: availability?.isOnline ?? false,
    is_available: availability?.isAvailable ?? false,
    last_location_update: availability?.lastLocationUpdate ?? null,
  };
}

export function useDriverProfileIdentity({
  allowAdminBootstrap = false,
  enabled = true,
  queryKey,
  queryScope = "default",
}: UseDriverProfileIdentityOptions) {
  const { user, profiles } = useSessionContext();
  const { isAdmin } = useIsAdmin();
  // DEV-ONLY bypass: identity comes from fixtures, never from Supabase.
  const devBypass = isDevAuthBypassEnabled();

  const sessionDriverProfile = profiles.find(
    (profile) => profile.profileType === "driver",
  );

  const resolvedQueryKey =
    queryKey ?? ["driver-profile-identity", queryScope, user?.id ?? null];

  const query = useQuery({
    queryKey: resolvedQueryKey,
    queryFn: async (): Promise<DriverDataRecord | null> => {
      if (!user) {
        return null;
      }

      const { mobilityService } = await import("@/core/mobility/services/runtime");
      const existing = (await mobilityService.getDriverData(user.id)) as DriverDataRecord | null;
      if (existing || !allowAdminBootstrap || !isAdmin) {
        return withCanonicalAvailability(existing);
      }

      const result = await MobilityRpcService.ensureAdminDriverProfile();
      if (!result.success || !result.data) {
        throw new Error(result.error || "Falha ao preparar perfil operacional de motorista");
      }

      const driverData = resolveDriverDataRecord(result.data);
      if (!driverData) {
        throw new Error("Resposta invalida ao preparar perfil operacional de motorista");
      }

      return withCanonicalAvailability(driverData);
    },
    enabled: enabled && !!user && !devBypass,
    retry: false,
  });

  const driverProfileId = query.data?.profile_id ?? sessionDriverProfile?.id ?? null;

  if (devBypass) {
    return {
      user,
      driverData: DEV_DRIVER_DATA,
      driverProfileId: DEV_DRIVER_DATA.profile_id,
      sessionDriverProfile,
      isRegistered: true,
      isLoading: false,
      error: null,
      refetch: query.refetch,
    };
  }

  return {
    user,
    driverData: query.data,
    driverProfileId,
    sessionDriverProfile,
    isRegistered: Boolean(driverProfileId),
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}
