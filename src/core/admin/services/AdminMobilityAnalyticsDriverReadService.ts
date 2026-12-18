import { supabase } from "@/integrations/supabase";
import type { Tables } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";

type ErrorLike = { message?: string | null; code?: string | null } | null;

type QueryPayload<TRow> = {
  data: TRow[] | null;
  error: ErrorLike;
};

type TableClient<TRow> = PromiseLike<QueryPayload<TRow>> & {
  select(columns: string): TableClient<TRow>;
  in(column: string, values: readonly string[]): TableClient<TRow>;
  order(column: string, options: { ascending: boolean }): TableClient<TRow>;
  range(from: number, to: number): TableClient<TRow>;
};

const ANALYTICS_DRIVER_PAGE_SIZE = 1000;

type AnalyticsDriverDbClient = {
  from<TRow = Record<string, unknown>>(table: string): TableClient<TRow>;
};

const analyticsDriverDb = supabase as unknown as AnalyticsDriverDbClient;

// Schema gerado: profiles.name é string não anulável;
// display_name/avatar_url são anuláveis. driver_data.profile_id
// e is_verified também são não anuláveis.
type DriverIdentityRelation = {
  name: string;
  display_name: string | null;
  avatar_url: string | null;
};

type AnalyticsDriverMetricDbRow = Pick<
  Tables<"driver_data">,
  "profile_id" | "is_verified"
>;

type AnalyticsDriverDirectoryDbRow = Pick<
  Tables<"driver_data">,
  "profile_id"
> & {
  profiles:
    | DriverIdentityRelation
    | readonly DriverIdentityRelation[]
    | null;
};

export interface AdminMobilityAnalyticsDriverMetricRow {
  id: string;
  is_verified: boolean;
}

export interface AdminMobilityAnalyticsDriverDirectoryRow {
  id: string;
  name: string;
  profile: {
    name: string;
    avatar_url: string | null;
  };
}

function malformed(detail: string): Error {
  return new Error(
    `AdminMobilityAnalyticsDriverReadService: leitura malformada (${detail})`,
  );
}

function requirePage<TRow>(data: TRow[] | null): TRow[] {
  // Payload nulo/não-lista sem erro não é "nenhum motorista":
  // é leitura não comprovada e não pode virar total zero.
  if (!Array.isArray(data)) throw malformed("payload sem lista de motoristas");
  return data;
}

function requireProfileId(value: unknown): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw malformed("profile_id ausente");
  }
  return value;
}

function requireIdentity(
  value: AnalyticsDriverDirectoryDbRow["profiles"],
): DriverIdentityRelation {
  // profiles!inner: ausência de perfil é malformação, não um
  // motorista genérico inventado para o ranking.
  const profile = Array.isArray(value)
    ? value.length === 1
      ? value[0]
      : null
    : value;
  if (!profile || typeof profile !== "object") {
    throw malformed("perfil ausente no diretório");
  }
  const { name, display_name: displayName, avatar_url: avatarUrl } = profile;
  if (typeof name !== "string" || name.trim() === "") {
    throw malformed("profiles.name ausente");
  }
  if (displayName !== null && typeof displayName !== "string") {
    throw malformed("profiles.display_name malformado");
  }
  if (avatarUrl !== null && typeof avatarUrl !== "string") {
    throw malformed("profiles.avatar_url malformado");
  }
  return profile;
}

/**
 * Temporary analytics driver read boundary while G104 aggregate RPC is pending.
 *
 * Global analytics only needs driver cardinality + verification. Identity is
 * fetched separately and only for driver ids that can actually appear in the
 * selected-window ranking. Operational presence remains owned exclusively by
 * driver_availability and never enters this service.
 *
 * Both reads are exhausted page by page (stable order by profile_id): a
 * single PostgREST request silently caps at 1000 rows, which would turn
 * driver totals, the verification rate and the ranking directory into
 * numbers about an arbitrary subset. An error on any page aborts the
 * read — no partial set is ever returned as if it were the whole set.
 * Malformed payloads/rows (null page, missing identity, non-boolean
 * is_verified, duplicate or unrequested driver) also abort: an
 * unproven read is never reported as zero drivers, an unverified
 * driver or an invented name.
 */
export class AdminMobilityAnalyticsDriverReadService {
  static async listMetricRows(): Promise<AdminMobilityAnalyticsDriverMetricRow[]> {
    try {
      const rows: AnalyticsDriverMetricDbRow[] = [];

      for (let from = 0; ; from += ANALYTICS_DRIVER_PAGE_SIZE) {
        const { data, error } = await analyticsDriverDb
          .from<AnalyticsDriverMetricDbRow>("driver_data")
          .select("profile_id, is_verified")
          .order("profile_id", { ascending: true })
          .range(from, from + ANALYTICS_DRIVER_PAGE_SIZE - 1);

        if (error) throw error;

        const page = requirePage(data);
        rows.push(...page);
        if (page.length < ANALYTICS_DRIVER_PAGE_SIZE) break;
      }

      const seen = new Set<string>();
      return rows.map((row) => {
        const id = requireProfileId(row?.profile_id);
        if (seen.has(id)) throw malformed("motorista duplicado na métrica");
        seen.add(id);
        if (typeof row.is_verified !== "boolean") {
          throw malformed("is_verified malformado");
        }
        return { id, is_verified: row.is_verified };
      });
    } catch (error) {
      logger.error(
        "AdminMobilityAnalyticsDriverReadService.listMetricRows",
        error as Error,
      );
      throw error;
    }
  }

  static async listDirectory(
    profileIds: readonly string[],
  ): Promise<AdminMobilityAnalyticsDriverDirectoryRow[]> {
    if (!Array.isArray(profileIds)) throw malformed("ids malformados");
    // Id malformado não some em silêncio: o ranking pedido seria
    // outro sem ninguém saber.
    const uniqueProfileIds = [...new Set(profileIds.map(requireProfileId))];
    if (uniqueProfileIds.length === 0) return [];

    try {
      const rows: AnalyticsDriverDirectoryDbRow[] = [];

      for (let from = 0; ; from += ANALYTICS_DRIVER_PAGE_SIZE) {
        const { data, error } = await analyticsDriverDb
          .from<AnalyticsDriverDirectoryDbRow>("driver_data")
          .select("profile_id, profiles!inner(name, display_name, avatar_url)")
          .in("profile_id", uniqueProfileIds)
          .order("profile_id", { ascending: true })
          .range(from, from + ANALYTICS_DRIVER_PAGE_SIZE - 1);

        if (error) throw error;

        const page = requirePage(data);
        rows.push(...page);
        if (page.length < ANALYTICS_DRIVER_PAGE_SIZE) break;
      }

      const requested = new Set(uniqueProfileIds);
      const seen = new Set<string>();
      return rows.map((row) => {
        const id = requireProfileId(row?.profile_id);
        if (!requested.has(id)) {
          throw malformed("motorista não pedido no diretório");
        }
        if (seen.has(id)) throw malformed("motorista duplicado no diretório");
        seen.add(id);
        const profile = requireIdentity(row.profiles);
        const displayName = profile.display_name?.trim();
        const name = displayName ? displayName : profile.name.trim();
        return {
          id,
          name,
          profile: { name, avatar_url: profile.avatar_url },
        };
      });
    } catch (error) {
      logger.error(
        "AdminMobilityAnalyticsDriverReadService.listDirectory",
        error as Error,
        { profileCount: uniqueProfileIds.length },
      );
      throw error;
    }
  }
}
