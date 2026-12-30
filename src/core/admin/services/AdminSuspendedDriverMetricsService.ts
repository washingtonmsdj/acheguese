import { AdminDriverLifecycleMetricsService } from "@/core/admin/services/AdminDriverLifecycleMetricsService";
import { supabase } from "@/integrations/supabase";
import type { Tables } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import { fetchAllRowsInChunks } from "@/shared/utils/exhaustiveRead";

type ErrorLike = { message?: string | null; code?: string | null } | null;
type QueryPayload<TRow> = {
  data: TRow[] | null;
  error: ErrorLike;
};
type QueryBuilder<TRow> = {
  select(columns: string): QueryBuilder<TRow>;
  in(column: string, values: readonly string[]): QueryBuilder<TRow>;
  order(column: string, options?: { ascending?: boolean }): QueryBuilder<TRow>;
  range(from: number, to: number): PromiseLike<QueryPayload<TRow>>;
};

type AdminSuspendedDriverDbClient = {
  from<TRow = Record<string, unknown>>(table: string): QueryBuilder<TRow>;
};

const db = supabase as unknown as AdminSuspendedDriverDbClient;

type DriverProfileIdRow = Pick<Tables<"driver_data">, "profile_id">;

/**
 * Intersects suspended profile ids with the driver domain before loading
 * lifecycle metrics. This keeps non-driver suspended profiles out of the
 * "Motoristas Suspensos" read model and avoids one ride query per profile.
 */
export class AdminSuspendedDriverMetricsService {
  static async load(suspendedProfileIds: readonly string[]) {
    const allProfileIds = [...new Set(suspendedProfileIds.filter(Boolean))];
    if (allProfileIds.length === 0) {
      return AdminDriverLifecycleMetricsService.load([]);
    }

    try {
      // Lotes de ids + paginacao exaustiva (SSOT exhaustiveRead):
      // .in() unico com todos os suspensos estourava a URL e cortava
      // em 1000 linhas sem erro ("nenhum suspenso" inventado).
      const { data, error } = await fetchAllRowsInChunks<
        DriverProfileIdRow,
        string
      >(allProfileIds, (chunk, from, to) =>
        db
          .from<DriverProfileIdRow>("driver_data")
          .select("profile_id")
          .in("profile_id", chunk)
          .order("profile_id", { ascending: true })
          .range(from, to),
      );

      if (error) throw error;
      // Null payload without error is not "no suspended drivers".
      if (!Array.isArray(data)) {
        throw new Error("Resposta inválida ao carregar motoristas suspensos.");
      }

      const requested = new Set(allProfileIds);
      const seen = new Set<string>();
      const driverProfileIds: string[] = [];
      for (const row of data) {
        const profileId = row?.profile_id;
        if (
          typeof profileId !== "string" ||
          !profileId ||
          !requested.has(profileId) ||
          seen.has(profileId)
        ) {
          throw new Error("Resposta inválida ao carregar motoristas suspensos.");
        }
        seen.add(profileId);
        driverProfileIds.push(profileId);
      }

      return AdminDriverLifecycleMetricsService.load(driverProfileIds);
    } catch (error) {
      logger.error("AdminSuspendedDriverMetricsService.load", error as Error, {
        profileCount: allProfileIds.length,
      });
      throw error;
    }
  }
}
