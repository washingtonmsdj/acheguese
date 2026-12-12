import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import { trackError } from "@/shared/utils/errorTracking";
import { RoleService } from "@/core/authorization/services/RoleService";
import { activeBanReader } from "@/core/trust/services/ActiveBanReader";
import type { ProfileContext, ProfileRow as Profile } from "./types";
import type {
  ProfilePermissions,
  ProfileStatus,
} from "@/core/profiles/contracts/ProfileRuntimeContracts";
import type { ActiveBanStatus } from "./profile.service.types";
import {
  calculatePlan,
  calculateProfileStatus,
  calculateReputation,
} from "./profile.service.rules";
import { mapProfileContext } from "./profile.service.presenters";

type ProfileContextDependencies = {
  userId: string;
  getActiveProfile: (userId: string) => Promise<Profile | null>;
  activeProfile?: Profile;
  roles?: Promise<string[]>;
};

async function calculatePermissions(
  status: ProfileStatus,
  profile: Profile,
  rolesPromise?: Promise<string[]>,
): Promise<ProfilePermissions> {
  if (status.isBlocked || status.isSuspended) {
    return {
      canPost: false,
      canComment: false,
      canMessage: false,
      canCreateBusiness: false,
      canModerate: false,
    };
  }

  if (!status.isActive) {
    return {
      canPost: false,
      canComment: false,
      canMessage: true,
      canCreateBusiness: false,
      canModerate: false,
    };
  }

  const roles = rolesPromise ? await rolesPromise : await RoleService.getUserRoles(profile.user_id);
  const canModerate = roles.some((role) =>
    ["admin", "moderator"].includes(role),
  );

  return {
    canPost: true,
    canComment: true,
    canMessage: true,
    canCreateBusiness: true,
    canModerate,
  };
}

async function getActiveBanStatus(): Promise<ActiveBanStatus> {
  return activeBanReader.readCurrent();
}

async function getUserSubscription(userId: string) {
  const { data, error } = await supabase
    .from("user_subscriptions")
    .select("*")
    .eq("user_id", userId)
    .eq("active", true)
    .maybeSingle();

  // A valid empty result means no active subscription; PostgREST failures
  // must never be reported as a confirmed basic plan.
  if (error) throw error;
  return data;
}

export async function getProfileContextAggregate(
  deps: ProfileContextDependencies,
): Promise<ProfileContext | null> {
  const { userId } = deps;

  try {
    const profile = deps.activeProfile ?? await deps.getActiveProfile(userId);
    if (!profile) {
      logger.warn("No active profile found for user", { userId });
      return null;
    }

    const [hasActiveBan, subscription] = await Promise.all([
      getActiveBanStatus(),
      getUserSubscription(userId),
    ]);

    const status = calculateProfileStatus(profile, hasActiveBan);
    const permissions = await calculatePermissions(status, profile, deps.roles);

    return mapProfileContext({
      profile,
      status,
      permissions,
      plan: calculatePlan(subscription),
      reputation: calculateReputation(profile),
    });
  } catch (error) {
    logger.error("Error getting profile context:", error);
    const trackedError =
      error instanceof Error
        ? error
        : new Error(
            typeof error === "object" &&
            error !== null &&
            "message" in error &&
            typeof error.message === "string"
              ? error.message
              : String(error),
          );
    trackError(trackedError, {
      component: "profile.context.aggregate",
      action: "getProfileContextAggregate",
      metadata: { userId },
    });
    throw error;
  }
}
