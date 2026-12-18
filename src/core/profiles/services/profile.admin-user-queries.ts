import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import { trackError } from "@/shared/utils/errorTracking";
import { sanitizeForILike } from "@/shared/utils/sqlSanitization";
import { chunkIds, fetchAllRows } from "@/shared/utils/exhaustiveRead";
import { mapAdminUserList } from "./profile.service.admin-rules";
import { ProfileRpcService } from "./ProfileRpcService";
import type { ProfilePermissions, ProfileStatus } from "@/core/profiles/contracts/ProfileRuntimeContracts";
import type { PassengerRatingRow, UserListRow } from "./profile.service.types";

const TABLE = "profiles";

interface QueryError {
  message?: string | null;
  code?: string | null;
}

interface QueryArrayResult<T> {
  data: T[] | null;
  error: QueryError | null;
  count?: number | null;
}

interface QuerySingleResult<T> {
  data: T | null;
  error: QueryError | null;
  count?: number | null;
}

interface QueryBuilder<TRow> extends PromiseLike<QueryArrayResult<TRow>> {
  select: (
    columns?: string,
    options?: { count?: "exact"; head?: boolean },
  ) => QueryBuilder<TRow>;
  eq: (column: string, value: unknown) => QueryBuilder<TRow>;
  neq: (column: string, value: unknown) => QueryBuilder<TRow>;
  ilike: (column: string, value: string) => QueryBuilder<TRow>;
  gte: (column: string, value: string | number) => QueryBuilder<TRow>;
  lte: (column: string, value: string | number) => QueryBuilder<TRow>;
  order: (column: string, options?: { ascending?: boolean }) => QueryBuilder<TRow>;
  limit: (value: number) => QueryBuilder<TRow>;
  maybeSingle: () => Promise<QuerySingleResult<TRow>>;
}

interface ProfileAdminQueriesDbClient {
  from: <TRow = never>(table: string) => QueryBuilder<TRow>;
}

const profileAdminQueriesDb = supabase as unknown as ProfileAdminQueriesDbClient;

/**
 * SSOT erro≠vazio das leituras admin deste modulo: erro PostgREST nunca
 * vira lista vazia (falso "nenhum suspenso/ranking vazio"); propaga para
 * o caller, que ja trata com toast. Vazio confirmado segue [].
 */
function throwOnAdminProfileReadError(error: unknown, action: string): void {
  if (!error) return;
  trackError(error instanceof Error ? error : new Error(
    (error as QueryError).message ?? `Error in ${action}`,
  ), {
    component: "profile.queries",
    action,
    metadata: { error },
  });
  throw error;
}

/**
 * Todos os perfis suspensos (leitura exaustiva, sem teto silencioso).
 * Falha de leitura lanca: erro nao e "nenhum suspenso" — quem chama
 * (painel de moderacao) precisa mostrar indisponibilidade, nao vazio.
 */
export async function getSuspendedUsers(): Promise<
  Array<{
    id: string;
    name: string;
    status: ProfileStatus;
    avatar_url?: string;
    verified: boolean;
    permissions: ProfilePermissions;
    reputation: number;
  }>
> {
  const { data, error } = await fetchAllRows<{ id: string }>((from, to) =>
    supabase
      .from(TABLE)
      .select("id")
      .eq("is_suspended", true)
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to),
  );

  throwOnAdminProfileReadError(error, "getSuspendedUsers");

  const profileIds = (data ?? []).map((profile) => profile.id);
  if (profileIds.length === 0) return [];

  const users: ReturnType<typeof mapAdminUserList> = [];
  for (const chunk of chunkIds(profileIds)) {
    const profiles =
      await ProfileRpcService.getAccessibleProfiles<UserListRow[]>({
        profileIds: chunk,
      });
    users.push(...mapAdminUserList(profiles));
  }
  return users;
}

export async function resolveOwnedProfileIds(userId: string): Promise<string[]> {
  const { data: byUserId, error: byUserIdError } = await supabase
    .from(TABLE)
    .select("id")
    .eq("user_id", userId);
  throwOnAdminProfileReadError(byUserIdError, "resolveOwnedProfileIds");

  const idsByUser = ((byUserId as Array<{ id: string }> | null) || []).map((p) => p.id);
  if (idsByUser.length > 0) return idsByUser;

  const { data: byProfileId, error: byProfileIdError } = await supabase
    .from(TABLE)
    .select("id")
    .eq("id", userId)
    .limit(1);
  throwOnAdminProfileReadError(byProfileIdError, "resolveOwnedProfileIds");

  return ((byProfileId as Array<{ id: string }> | null) || []).map((p) => p.id);
}

export async function resolveProfileIdByUserId(userId: string): Promise<string | null> {
  const { data } = await supabase
    .from(TABLE)
    .select("id")
    .eq("user_id", userId)
    .maybeSingle();
  return data?.id ?? null;
}

export async function getPassengerRatings(params: {
  minRides: number;
  limit: number;
  ascending: boolean;
  maxRating?: number;
  errorLabel: string;
}): Promise<PassengerRatingRow[]> {
  let query = profileAdminQueriesDb
    .from<PassengerRatingRow>(TABLE)
    .select(
      "id, name, avatar_url, passenger_rating, passenger_trust_level, passenger_completed_rides",
    )
    .gte("passenger_completed_rides", params.minRides)
    .order("passenger_rating", { ascending: params.ascending })
    .order("id", { ascending: true })
    .limit(params.limit);

  if (typeof params.maxRating === "number") {
    query = query.lte("passenger_rating", params.maxRating);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(
      `Failed to load ${params.errorLabel}: ${error.message ?? "unknown error"}`,
    );
  }
  return (data as PassengerRatingRow[] | null) || [];
}

export async function isUsernameAvailable(
  username: string,
  excludeProfileId?: string,
): Promise<boolean> {
  try {
    let query = supabase.from(TABLE).select("id").eq("username", username);

    if (excludeProfileId) {
      query = query.neq("id", excludeProfileId);
    }

    const { data, error } = await query.maybeSingle();

    if (error) {
      logger.error("[profile.queries] isUsernameAvailable error:", error);
      return false;
    }

    return !data;
  } catch (error) {
    logger.error("[profile.queries] isUsernameAvailability check failed:", error);
    return false;
  }
}

export async function checkUsernameExists(
  username: string,
  excludeId?: string,
): Promise<boolean> {
  try {
    let query = supabase.from(TABLE).select("id").eq("username", username).limit(1);

    if (excludeId) {
      query = query.neq("id", excludeId);
    }

    const { data, error } = await query.maybeSingle();
    if (error) {
      logger.error("[profile.queries] checkUsernameExists error:", error);
      throw new Error(`Failed to check username existence: ${error.message}`);
    }

    return !!data;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Failed to check")) {
      throw error;
    }
    logger.error("[profile.queries] checkUsernameExists unexpected error:", error);
    throw new Error("Infrastructure error checking username");
  }
}

export async function getSimilarUsernames(
  username: string,
  limit = 20,
): Promise<string[]> {
  try {
    const sanitizedUsername = sanitizeForILike(username);
    if (!sanitizedUsername) return [];

    const { data, error } = await supabase
      .from(TABLE)
      .select("username")
      .ilike("username", `${sanitizedUsername}%`)
      .limit(limit);

    if (error) {
      logger.error("[profile.queries] getSimilarUsernames error:", error);
      throw new Error(`Failed to get similar usernames: ${error.message}`);
    }

    return (data || [])
      .map((d: { username: string | null }) => d.username)
      .filter((u): u is string => !!u);
  } catch (error) {
    logger.error("[profile.queries] getSimilarUsernames unexpected error:", error);
    throw new Error("Infrastructure error getting similar usernames");
  }
}

export async function getUsernameHistory(profileId: string): Promise<
  Array<{
    id: string;
    profile_id: string;
    old_username: string;
    new_username: string;
    change_reason: string;
    changed_at: string;
  }>
> {
  try {
    const { data, error } = await supabase
      .from("profile_username_history")
      .select("*")
      .eq("profile_id", profileId)
      .order("changed_at", { ascending: false });

    if (error) {
      logger.error("[profile.queries] getUsernameHistory error:", error);
      throw new Error(`Failed to get username history: ${error.message}`);
    }

    return data || [];
  } catch (error) {
    logger.error("[profile.queries] getUsernameHistory unexpected error:", error);
    throw new Error("Infrastructure error getting username history");
  }
}
