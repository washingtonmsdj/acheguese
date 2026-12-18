import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import { DriverAvailabilityService } from "@/core/mobility/services/DriverAvailabilityService";
import {
  aggregateCompletedRideSessions,
  resolveCompletedRideSessionPage,
  type CompletedRideSession,
} from "@/core/mobility/services/driverActivityAggregates";

export interface DriverActivityStats {
  isCurrentlyOnline: boolean;
  availabilityStatus: "offline" | "online_warming_up" | "online_available" | "busy";
  lastSeenAt: string | null;
  activeRideId: string | null;
  completedRideMinutesTotal: number;
  completedRideCount: number;
  averageCompletedRideMinutes: number;
  completedRideMinutesToday: number;
  completedRideMinutesThisWeek: number;
  completedRideMinutesThisMonth: number;
}

const DRIVER_ACTIVITY_SESSION_PAGE_SIZE = 300;

async function listCompletedRideSessions(
  driverProfileId: string,
): Promise<CompletedRideSession[]> {
  // Pagina até esgotar: o agregado se chama "Histórico/Total", então um
  // LIMIT silencioso (a versão anterior parava em 300) subnotificava
  // contagem e minutos de qualquer motorista com mais de 300 corridas.
  const sessions: CompletedRideSession[] = [];
  for (let page = 0; ; page += 1) {
    const from = page * DRIVER_ACTIVITY_SESSION_PAGE_SIZE;
    const { data, error } = await supabase
      .from("ride_requests")
      .select("started_at, completed_at")
      .eq("driver_profile_id", driverProfileId)
      .not("started_at", "is", null)
      .not("completed_at", "is", null)
      .order("completed_at", { ascending: false })
      .range(from, from + DRIVER_ACTIVITY_SESSION_PAGE_SIZE - 1);

    if (error) throw error;
    // Forma provada na barreira do agregador (onda48), sem cast
    // integral; a paginação mede a página crua, não a filtrada —
    // linha descartada não encerra a busca antes do histórico antigo.
    const sessionPage = resolveCompletedRideSessionPage(data);
    sessions.push(...sessionPage.sessions);
    if (sessionPage.rawRowCount < DRIVER_ACTIVITY_SESSION_PAGE_SIZE) return sessions;
  }
}

/**
 * Read model for the driver activity card.
 *
 * Current presence comes exclusively from driver_availability. Historical
 * duration is intentionally ride duration, not "online time": the product does
 * not persist presence sessions today, so inventing an online-session timeline
 * from ride rows would be semantically incorrect.
 *
 * The ride_requests projection is exactly the two consumed fields
 * (started_at, completed_at) — total/count/average and the today/week/month
 * buckets all derive from them over the whole sample, so neither the columns
 * nor the rows can be narrowed without changing the stats. Locked by
 * directReadProjections.spec.
 */
export class DriverActivityStatsService {
  static async getStats(driverProfileId: string): Promise<DriverActivityStats | null> {
    try {
      const [availability, rides] = await Promise.all([
        DriverAvailabilityService.getStatus(driverProfileId),
        listCompletedRideSessions(driverProfileId),
      ]);

      const aggregates = aggregateCompletedRideSessions(rides);

      return {
        isCurrentlyOnline: availability?.isOnline ?? false,
        availabilityStatus: availability?.status ?? "offline",
        lastSeenAt: availability?.lastSeenAt ?? null,
        activeRideId: availability?.activeRideId ?? null,
        completedRideMinutesTotal: aggregates.completedRideMinutesTotal,
        completedRideCount: aggregates.completedRideCount,
        averageCompletedRideMinutes: aggregates.averageCompletedRideMinutes,
        completedRideMinutesToday: aggregates.completedRideMinutesToday,
        completedRideMinutesThisWeek: aggregates.completedRideMinutesThisWeek,
        completedRideMinutesThisMonth: aggregates.completedRideMinutesThisMonth,
      };
    } catch (error) {
      logger.error("DriverActivityStatsService.getStats", error as Error, {
        driverProfileId,
      });
      return null;
    }
  }
}
