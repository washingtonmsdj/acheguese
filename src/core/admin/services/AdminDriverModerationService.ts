import { profileService } from "@/core/profiles/services/ProfileService";
import { DriverModerationEventsService } from "@/core/mobility/services/runtime";
import { logger } from "@/shared/utils/logger";

export interface DriverModerationRow {
  id: string;
  verification_status?: "pending" | "verified" | "rejected" | "none" | null;
  verification_rejection_reason?: string | null;
  is_suspended?: boolean | null;
  suspended_at?: string | null;
  suspended_until?: string | null;
  suspension_reason?: string | null;
  updated_at?: string;
}

export interface SuspensionHistoryEntry {
  id: string;
  action: string;
  reason?: string;
  admin_name: string;
  created_at: string;
}

interface VerificationContext {
  verificationStatus?: "pending" | "verified" | "rejected" | "none" | null;
  fallbackVerified?: boolean;
}

export class AdminDriverModerationService {
  static resolveVerificationStatus(
    context: VerificationContext,
  ): "pending" | "verified" | "rejected" {
    if (context.verificationStatus === "verified") return "verified";
    if (context.verificationStatus === "rejected") return "rejected";
    if (context.verificationStatus === "pending") return "pending";

    return context.fallbackVerified ? "verified" : "pending";
  }

  static async getModerationRows(profileIds: string[]): Promise<Map<string, DriverModerationRow>> {
    if (profileIds.length === 0) return new Map<string, DriverModerationRow>();

    try {
      const [decisions, profileRows] = await Promise.all([
        DriverModerationEventsService.listLatestDecisionsByDriverProfiles(profileIds),
        profileService.getAccessibleProfilesByIds(profileIds) as Promise<DriverModerationRow[]>,
      ]);
      const profileById = new Map(profileRows.map((row) => [row.id, row]));
      return new Map(
        profileIds.map((profileId) => {
          const decision = decisions.get(profileId);
          const profile = profileById.get(profileId);
          const row: DriverModerationRow = {
            id: profileId,
            // No decision is not the same as pending. The registration read model
            // supplies driver_data.is_verified as the canonical fallback.
            verification_status: decision
              ? decision.action === "approved"
                ? "verified"
                : "rejected"
              : null,
            verification_rejection_reason:
              decision?.action === "rejected" ? decision.reason : null,
            // Profile absent from the read is unknown suspension state, never
            // proof of "not suspended".
            is_suspended: profile ? (profile.is_suspended ?? null) : null,
            suspended_at: profile?.suspended_at ?? null,
            suspended_until: profile?.suspended_until ?? null,
            suspension_reason: profile?.suspension_reason ?? null,
            updated_at: decision?.created_at ?? profile?.updated_at,
          };
          return [profileId, row];
        }),
      );
    } catch (error) {
      // A failed moderation read is not an empty moderation state: returning
      // an empty map made every driver look unsuspended/undecided (fail-open
      // in the admin directory, cancellation metrics and reputation stats).
      logger.error("AdminDriverModerationService.getModerationRows", error as Error);
      throw error;
    }
  }

  static async getFallbackSuspensionHistory(
    driverProfileId: string,
  ): Promise<SuspensionHistoryEntry[]> {
    type FallbackProfileRow = {
      id?: string;
      is_suspended?: boolean | null;
      suspended_at?: string | null;
      suspended_until?: string | null;
      suspension_reason?: string | null;
      updated_at?: string | null;
    };
    let data: FallbackProfileRow | null = null;
    try {
      data = (await profileService.getAccessibleProfileById(driverProfileId)) as FallbackProfileRow | null;
    } catch (error) {
      // A failed read is not a clean suspension history.
      logger.error(
        "AdminDriverModerationService.getFallbackSuspensionHistory",
        error as Error,
      );
      throw error;
    }
    if (!data) {
      // Missing profile is not proof the driver was never suspended.
      throw new Error(
        `AdminDriverModerationService.getFallbackSuspensionHistory: perfil do motorista nao encontrado (${driverProfileId})`,
      );
    }

    const history: SuspensionHistoryEntry[] = [];

    if (data.suspended_at) {
      history.push({
        id: `${data.id}-suspended`,
        action: "suspended",
        reason: data.suspension_reason || undefined,
        admin_name: "Admin",
        created_at: data.suspended_at,
      });
    }

    if (!data.is_suspended && data.suspended_at) {
      history.push({
        id: `${data.id}-reactivated`,
        action: "reactivated",
        admin_name: "Admin",
        created_at: data.updated_at || data.suspended_until || data.suspended_at,
      });
    }

    return history.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }
}
