/**
 * Admin Queries - SSOT v2.0
 *
 * Operações de leitura para o módulo administrativo.
 * Não contém mutações.
 */

import {
  adminCommunityAlertsService,
  adminCommunityIssuesService,
  adminNotificationsService,
} from "@/core/admin";
import { adminClassifiedsService } from "@/core/admin/services/AdminClassifiedsService";
import { AdminDriverModerationService } from "@/core/admin/services/AdminDriverModerationService";
import { AdminDriverPresenceReadService } from "@/core/admin/services/AdminDriverPresenceReadService";
import { adminMobilityService } from "@/core/admin/services/AdminMobilityService";
import { adminStatsService } from "@/core/admin/services/AdminStatsService";
import {
  LEGACY_RIDE_STATUS_ALIASES,
  QUERYABLE_CLOSED_RIDE_STATUSES,
} from "@/core/mobility/core/RideLifecycleStatus";
import { RIDE_STATE } from "@/core/mobility/core/RideStateMachine";
import {
  parseFareMoney,
  resolveFareAmount,
} from "@/core/mobility/services/fareMoney";
import { profileService } from "@/core/profiles/services/ProfileService";
import { logger } from "@/shared/utils/logger";
import type {
  ActiveRide,
  AdminModuleCoverage,
  AdminOperationalHealth,
  AdminOperationalOverview,
  OnlineDriver,
  RealtimeMetrics,
  ReputationStats,
} from "./types";
import { getAverageDriverRating } from "./driverRatingAverage";

type RawRecord = Record<string, unknown>;

const CLOSED_RIDE_STATUS_SET = new Set<string>(QUERYABLE_CLOSED_RIDE_STATUSES);
const AWAITING_DRIVER_TARGET_STATES = new Set<string>([
  RIDE_STATE.REQUESTED,
  RIDE_STATE.SEARCHING_DRIVER,
  RIDE_STATE.DRIVER_ASSIGNED,
]);
const AWAITING_DRIVER_STATUS_SET = new Set<string>([
  ...AWAITING_DRIVER_TARGET_STATES,
  ...Object.entries(LEGACY_RIDE_STATUS_ALIASES)
    .filter(([, canonical]) => AWAITING_DRIVER_TARGET_STATES.has(canonical))
    .map(([legacy]) => legacy),
]);

function getNumeric(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return fallback;
}

function getString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function isTruthy(value: unknown): boolean {
  return value === true || value === "true" || value === 1;
}

function calcStatus(count: number, pendingCount: number): AdminOperationalHealth {
  if (count <= 0) {
    return "inactive";
  }

  if (pendingCount > Math.max(5, Math.ceil(count * 0.2))) {
    return "attention";
  }

  return "healthy";
}

function toOnlineDriver(raw: RawRecord): OnlineDriver {
  const id = getString(raw.profile_id);
  // Presenca sem linha no diretorio (ou campo nao provado) fica null:
  // nunca nome/nota/corridas inventados. O diretorio ja valida o
  // contrato na fronteira; aqui so o provado atravessa.
  const rating =
    typeof raw.rating === "number" &&
    Number.isFinite(raw.rating) &&
    raw.rating > 0 &&
    raw.rating <= 5
      ? Number(raw.rating.toFixed(2))
      : null;
  const totalRides =
    typeof raw.total_rides === "number" &&
    Number.isInteger(raw.total_rides) &&
    raw.total_rides >= 0
      ? raw.total_rides
      : null;

  return {
    id,
    name: getString(raw.name).trim() || null,
    avatar_url: getString(raw.avatar_url) || undefined,
    vehicle_model: getString(raw.vehicle_model) || undefined,
    vehicle_plate: getString(raw.vehicle_plate) || undefined,
    rating,
    total_rides: totalRides,
    last_location_update:
      getString(raw.last_location_update) || getString(raw.last_seen_at) || undefined,
    is_available: raw.is_available === true,
    current_ride_id: getString(raw.current_ride_id) || undefined,
  };
}

function toActiveRide(raw: RawRecord, namesByProfileId: Map<string, string>): ActiveRide {
  const passengerProfileId = getString(raw.passenger_profile_id);
  const driverProfileId = getString(raw.driver_profile_id);

  return {
    id: getString(raw.id),
    status: getString(raw.status, RIDE_STATE.REQUESTED),
    passenger_name: namesByProfileId.get(passengerProfileId) || "Passageiro",
    driver_name: namesByProfileId.get(driverProfileId) || "Aguardando motorista",
    origin: getString(raw.origin) || "Origem não informada",
    destination: getString(raw.destination) || "Destino não informado",
    created_at: getString(raw.created_at),
    current_price:
      parseFareMoney(raw.final_price) ?? parseFareMoney(raw.suggested_price),
  };
}

async function getProfileNames(profileIds: string[]): Promise<Map<string, string>> {
  if (profileIds.length === 0) {
    return new Map();
  }

  try {
    const summaries = await profileService.getProfilesSummary(profileIds);
    return new Map(
      summaries.map((profile) => [profile.id, profile.displayName || "Perfil"]),
    );
  } catch (error) {
    logger.error("admin.queries.getProfileNames", error as Error);
    return new Map();
  }
}

function getSystemHealth(metrics: {
  driversOnline: number;
  ridesPending: number;
  completionRate: number;
  resolvedRides: number;
}): RealtimeMetrics["systemHealth"] {
  if (metrics.driversOnline === 0 && metrics.ridesPending > 0) {
    return "critical";
  }

  if (metrics.ridesPending > Math.max(10, metrics.driversOnline * 2)) {
    return "warning";
  }

  if (metrics.resolvedRides > 10 && metrics.completionRate < 60) {
    return "warning";
  }

  return "healthy";
}

/**
 * Driver response latency is an event/lifecycle metric, not a driver-profile fact.
 * Dispatch writes driver_assigned_at when the offer is assigned and acceptance
 * writes driver_accepted_at. Missing or inverted timestamps are excluded rather
 * than converted into a fake zero-minute response.
 */
function getAverageDriverResponseTimeMinutes(rides: RawRecord[]): number | null {
  const samples = rides.flatMap((ride) => {
    const assignedAt = Date.parse(getString(ride.driver_assigned_at));
    const acceptedAt = Date.parse(getString(ride.driver_accepted_at));

    if (
      !Number.isFinite(assignedAt) ||
      !Number.isFinite(acceptedAt) ||
      acceptedAt < assignedAt
    ) {
      return [];
    }

    return [(acceptedAt - assignedAt) / 60_000];
  });

  if (samples.length === 0) return null;

  const average = samples.reduce((sum, value) => sum + value, 0) / samples.length;
  return Number(average.toFixed(1));
}

/**
 * Snapshot operacional em tempo real.
 */
export async function getRealtimeMetrics(): Promise<{
  metrics: RealtimeMetrics;
  activeRides: ActiveRide[];
  onlineDrivers: OnlineDriver[];
}> {
  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);

  const startOfWeek = new Date(now);
  startOfWeek.setDate(startOfWeek.getDate() - 7);

  const startOfMonth = new Date(now);
  startOfMonth.setDate(startOfMonth.getDate() - 30);

  try {
    const onlinePresence = await AdminDriverPresenceReadService.listOnline();
    const onlineProfileIds = onlinePresence.map((presence) => presence.profile_id);

    const [metricRidesRaw, activeRidesRaw, driverMetricRowsRaw, onlineDirectoryRaw] =
      await Promise.all([
        adminMobilityService.getRealtimeMetricRides(),
        adminMobilityService.getRealtimeOpenRides(),
        adminMobilityService.getRealtimeDriverMetricRows(),
        adminMobilityService.getRealtimeOnlineDriverDirectory(onlineProfileIds),
      ]);

    const rides = (metricRidesRaw as RawRecord[]) || [];
    const openRides = (activeRidesRaw as RawRecord[]) || [];
    const driverMetrics = (driverMetricRowsRaw as RawRecord[]) || [];
    const onlineDirectory = (onlineDirectoryRaw as RawRecord[]) || [];
    const driverByProfileId = new Map(
      onlineDirectory.map((driver) => [getString(driver.profile_id), driver]),
    );
    const onlineDrivers = onlinePresence.map((presence) =>
      toOnlineDriver({
        ...(driverByProfileId.get(presence.profile_id) ?? {}),
        profile_id: presence.profile_id,
        is_available: presence.is_available,
        last_location_update: presence.last_location_update,
        last_seen_at: presence.last_seen_at,
        current_ride_id: presence.active_ride_id,
      }),
    );

    const profileIds = [
      ...new Set(
        openRides
          .flatMap((ride) => [
            getString(ride.passenger_profile_id),
            getString(ride.driver_profile_id),
          ])
          .filter(Boolean),
      ),
    ];

    const namesByProfileId = await getProfileNames(profileIds);
    const activeRides = openRides.map((ride) => toActiveRide(ride, namesByProfileId));

    const ridesPending = rides.filter((ride) =>
      AWAITING_DRIVER_STATUS_SET.has(getString(ride.status).toLowerCase()),
    ).length;

    const ridesCompleted = rides.filter(
      (ride) => getString(ride.status).toLowerCase() === RIDE_STATE.COMPLETED,
    );
    const resolvedRidesCount = rides.filter((ride) =>
      CLOSED_RIDE_STATUS_SET.has(getString(ride.status).toLowerCase()),
    ).length;

    const ridesToday = rides.filter((ride) => {
      const createdAt = Date.parse(getString(ride.created_at));
      return Number.isFinite(createdAt) && createdAt >= startOfToday.getTime();
    }).length;

    const getCompletedValue = (startDate: Date) =>
      ridesCompleted
        .filter((ride) => {
          const completedAtRaw =
            getString(ride.completed_at) ||
            getString(ride.updated_at) ||
            getString(ride.created_at);
          const completedAt = Date.parse(completedAtRaw);
          return Number.isFinite(completedAt) && completedAt >= startDate.getTime();
        })
        .reduce(
          (sum, ride) => sum + resolveFareAmount(ride.final_price, ride.actual_fare),
          0,
        );

    const completedCount = ridesCompleted.length;
    const completionRate =
      resolvedRidesCount > 0
        ? Number(((completedCount / resolvedRidesCount) * 100).toFixed(1))
        : 0;

    // Sem avaliação não é nota 0: média só sobre avaliados; sem amostra, null.
    const averageRating = getAverageDriverRating(
      driverMetrics.map((driver) => ({ rating: driver.rating })),
    );
    const avgRating =
      averageRating === null ? null : Number(averageRating.toFixed(2));

    const avgResponseTime = getAverageDriverResponseTimeMinutes(rides);
    const driversVerified = driverMetrics.filter((driver) =>
      isTruthy(driver.is_verified),
    ).length;
    const driversTotal = driverMetrics.length;
    const driversOnline = onlinePresence.length;
    const driversPending = Math.max(driversTotal - driversVerified, 0);

    const systemHealth = getSystemHealth({
      driversOnline,
      ridesPending,
      completionRate,
      resolvedRides: resolvedRidesCount,
    });

    return {
      metrics: {
        driversOnline,
        driversTotal,
        driversVerified,
        driversPending,
        ridesActive: activeRides.length,
        ridesPending,
        ridesToday,
        ridesCompleted: completedCount,
        completedValueToday: getCompletedValue(startOfToday),
        completedValueWeek: getCompletedValue(startOfWeek),
        completedValueMonth: getCompletedValue(startOfMonth),
        avgResponseTime,
        avgRating,
        completionRate,
        lastUpdate: now.toISOString(),
        systemHealth,
      },
      activeRides,
      onlineDrivers,
    };
  } catch (error) {
    logger.error("admin.queries.getRealtimeMetrics", error as Error);
    // Erro nao e metrica zerada: propaga para hook/pagina mostrarem
    // erro honesto + retry (ja existem, eram inalcancaveis).
    throw error;
  }
}

/**
 * Estatísticas agregadas de reputação para administração.
 *
 * Erro de qualquer fonte propaga (nunca zeros inventados) e payload
 * inconsistente rejeita: contagem de verificados e exata (head count,
 * sem teto de listagem), rating medio so entre motoristas avaliados e
 * rating de passageiro e null enquanto nao houver fonte agregada.
 */
export async function getReputationStats(): Promise<ReputationStats> {
  const [driversWithStats, verifiedProfiles, profilesTotal] = await Promise.all([
    adminMobilityService.getDriversWithStats(),
    profileService.getVerifiedProfilesCount(),
    profileService.getTotalProfilesCount(),
  ]);

  if (!Array.isArray(driversWithStats)) {
    throw new Error("getReputationStats: lista de motoristas invalida");
  }
  for (const [label, value] of [
    ["perfis verificados", verifiedProfiles],
    ["total de perfis", profilesTotal],
  ] as const) {
    if (!Number.isInteger(value) || value < 0) {
      throw new Error(`getReputationStats: contagem invalida de ${label}`);
    }
  }
  if (verifiedProfiles > profilesTotal) {
    throw new Error("getReputationStats: verificados acima do total de perfis");
  }

  const driverProfileIds = new Set<string>();
  let ratedDrivers = 0;
  let ratingSum = 0;
  for (const driver of driversWithStats) {
    if (
      !driver ||
      typeof driver.profile_id !== "string" ||
      driver.profile_id.length === 0 ||
      driverProfileIds.has(driver.profile_id)
    ) {
      throw new Error("getReputationStats: motorista duplicado ou sem profile_id");
    }
    driverProfileIds.add(driver.profile_id);
    const rating = driver.rating;
    if (typeof rating !== "number" || !Number.isFinite(rating) || rating < 0 || rating > 5) {
      throw new Error("getReputationStats: rating de motorista fora do intervalo 0-5");
    }
    if (rating > 0) {
      ratedDrivers += 1;
      ratingSum += rating;
    }
  }

  const totalDrivers = driversWithStats.length;
  if (profilesTotal < totalDrivers) {
    throw new Error("getReputationStats: total de perfis menor que o de motoristas");
  }

  const moderationRows = await AdminDriverModerationService.getModerationRows([
    ...driverProfileIds,
  ]);
  // getModerationRows devolve mapa vazio em erro: tamanho/chave divergente
  // significa leitura incompleta, nao "nenhum suspenso".
  if (!(moderationRows instanceof Map) || moderationRows.size !== totalDrivers) {
    throw new Error("getReputationStats: moderacao incompleta para os motoristas");
  }
  let suspendedDrivers = 0;
  for (const profileId of driverProfileIds) {
    const row = moderationRows.get(profileId);
    if (!row || typeof row.is_suspended !== "boolean") {
      throw new Error("getReputationStats: linha de moderacao invalida");
    }
    if (row.is_suspended) suspendedDrivers += 1;
  }

  return {
    totalPassengers: profilesTotal - totalDrivers,
    avgPassengerRating: null,
    totalDrivers,
    avgDriverRating:
      ratedDrivers > 0 ? Number((ratingSum / ratedDrivers).toFixed(2)) : null,
    verifiedProfiles,
    suspendedDrivers,
  };
}

/**
 * Subscription simples para atualização de métricas.
 */
export function subscribeToMetrics(callback: () => void): () => void {
  const interval = globalThis.setInterval(() => {
    callback();
  }, 30000);

  return () => {
    globalThis.clearInterval(interval);
  };
}

function moduleCoverage(
  key: string,
  label: string,
  route: string,
  count: number,
  pendingCount: number,
  source: string,
): AdminModuleCoverage {
  return {
    key,
    label,
    route,
    count,
    pendingCount,
    status: calcStatus(count, pendingCount),
    source,
  };
}

/**
 * Visão consolidada operacional para dashboard/admin analytics.
 */
export async function getOperationalOverview(
  windowDays = 30,
): Promise<AdminOperationalOverview> {
  try {
    const [
      statsWithTrends,
      activity,
      recentActivity,
      alertStats,
      issueStats,
      notificationStats,
      pendingClassifiedReports,
      realtimeSnapshot,
    ] = await Promise.all([
      adminStatsService.getTableStatsWithTrends(windowDays),
      adminStatsService.getActivity(windowDays),
      adminStatsService.getRecentActivity(20),
      adminCommunityAlertsService.getStats(),
      adminCommunityIssuesService.getStats(),
      adminNotificationsService.getStats(),
      adminClassifiedsService.getPendingReportsCount(),
      getRealtimeMetrics(),
    ]);

    const stats = {
      profiles: statsWithTrends.stats.profiles ?? 0,
      businesses: statsWithTrends.stats.businesses ?? 0,
      professionals: statsWithTrends.stats.professionals ?? 0,
      classifieds: statsWithTrends.stats.classifieds ?? 0,
      events: statsWithTrends.stats.events ?? 0,
      posts: statsWithTrends.stats.posts ?? 0,
      comments: statsWithTrends.stats.comments ?? 0,
      drivers: statsWithTrends.stats.drivers ?? 0,
      ride_requests: statsWithTrends.stats.ride_requests ?? 0,
    };

    const totalRecords = Object.values(stats).reduce((sum, value) => sum + value, 0);

    const modules: AdminModuleCoverage[] = [
      moduleCoverage(
        "profiles",
        "Perfis e usuários",
        "/admin/usuarios",
        stats.profiles,
        0,
        "profiles + auth",
      ),
      moduleCoverage(
        "businesses",
        "Empresas",
        "/admin/empresas",
        stats.businesses,
        0,
        "business_data",
      ),
      moduleCoverage(
        "professionals",
        "Profissionais e serviços",
        "/admin/servicos",
        stats.professionals,
        0,
        "professional_services",
      ),
      moduleCoverage(
        "classifieds",
        "Classificados",
        "/admin/classificados",
        stats.classifieds,
        pendingClassifiedReports,
        "classifieds + classified_reports",
      ),
      moduleCoverage(
        "community",
        "Comunidade e feed",
        "/admin/moderacao",
        stats.posts + stats.comments,
        0,
        "posts + comments",
      ),
      moduleCoverage(
        "community-alerts",
        "Alertas comunitários",
        "/admin/community-alerts",
        alertStats.total,
        alertStats.underReview,
        "community_alerts",
      ),
      moduleCoverage(
        "community-issues",
        "Problemas urbanos",
        "/admin/community-issues",
        issueStats.total,
        issueStats.underReview,
        "community_issues",
      ),
      moduleCoverage(
        "notifications",
        "Notificações",
        "/admin/notifications",
        notificationStats.total,
        notificationStats.unread,
        "notifications",
      ),
      moduleCoverage(
        "territory-events",
        "Territórios e eventos",
        "/admin/territory-management",
        stats.events,
        0,
        "locations + events",
      ),
      moduleCoverage(
        "mobility",
        "Mobilidade",
        "/admin/analytics-mobilidade",
        stats.ride_requests + stats.drivers,
        realtimeSnapshot.metrics.ridesPending,
        "ride_requests + driver_data",
      ),
    ];

    return {
      generatedAt: new Date().toISOString(),
      windowDays,
      totalRecords,
      stats,
      trends: statsWithTrends.trends,
      modules,
      activity: activity.map((item) => ({
        date: item.date,
        posts: item.posts,
        users: item.users,
        businesses: item.businesses,
        eventos: item.eventos,
        classificados: item.classificados,
      })),
      recentActivity: recentActivity.map((item) => ({
        type: item.type,
        label: item.label,
        date: item.date,
      })),
    };
  } catch (error) {
    logger.error("admin.queries.getOperationalOverview", error as Error);
    // Erro nao e overview zerado: propaga para o AdminAnalytics
    // mostrar erro honesto + retry (ja existe, era inalcancavel).
    throw error;
  }
}
