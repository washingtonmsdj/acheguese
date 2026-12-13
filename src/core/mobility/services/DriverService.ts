/**
 * DriverService - canonical driver service.
 *
 * Driver aggregate over `profiles (driver)`, registration data and the
 * canonical `driver_availability` operational state.
 */

import type { Tables } from "@/integrations/supabase";
import { profileService } from "@/core/profiles/services/ProfileService";
import {
  getCompletedRidePaymentsByDriver,
  getDriverData,
  getDriverStatsDetailed,
} from "./mobility.queries";
import { updateDriverOnlineStatus } from "./mobility.mutations";
import { DriverAvailabilityService } from "./DriverAvailabilityService";
import { resolveFareAmount, sumFareAmounts } from "./fareMoney";
import {
  resolveDriverDataSummary,
  type DriverDataSummary,
} from "./driverDataRecord";
import { normalizeDriverRating } from "./driverRating";
import { normalizeRideCount } from "./driverCount";

type DriverDataRecord = Tables<"driver_data">;

export interface DriverProfile {
  id: string;
  profile_id: string;
  user_id: string;
  rating: number;
  total_rides: number;
  total_earnings: number;
  is_verified: boolean;
  is_active?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface DriverStats {
  total_rides: number;
  total_earnings: number;
  average_rating: number;
}

export interface WeeklyEarning {
  week: string;
  total: number;
}

interface DbRideData {
  created_at: string;
  actual_fare?: number | null;
  final_price?: number | null;
}

async function sumCompletedRidePayments(driverProfileId: string): Promise<number> {
  const payments = (await getCompletedRidePaymentsByDriver(
    driverProfileId,
  )) as DbRideData[];

  return sumFareAmounts(payments);
}

function mapDriverProfileRecord(
  userId: string,
  profileId: string,
  driverData: DriverDataSummary,
  totalEarnings: number,
  isActive: boolean,
): DriverProfile {
  return {
    id: profileId,
    profile_id: profileId,
    user_id: userId,
    rating: normalizeDriverRating(driverData.rating),
    total_rides: normalizeRideCount(driverData.total_rides),
    total_earnings: totalEarnings,
    is_verified: driverData.is_verified ?? false,
    is_active: isActive,
    created_at: driverData.created_at ?? undefined,
    updated_at: driverData.updated_at ?? undefined,
  };
}

export class DriverService {
  async getDriverProfile(userId: string): Promise<DriverProfile | null> {
    const driverProfile = await profileService.getProfileByType(userId, "driver");
    if (!driverProfile?.id) {
      return null;
    }

    // The query returns `unknown` for a narrow 6-field projection;
    // the summary is proven per field against this profile (onda42)
    // instead of being adopted with an integral cast.
    const driverData = resolveDriverDataSummary(
      await getDriverData(driverProfile.id),
      driverProfile.id,
    );

    if (!driverData) {
      return null;
    }

    const [availability, totalEarnings] = await Promise.all([
      DriverAvailabilityService.getStatus(driverProfile.id),
      sumCompletedRidePayments(driverProfile.id),
    ]);

    return mapDriverProfileRecord(
      userId,
      driverProfile.id,
      driverData,
      totalEarnings,
      availability?.isOnline ?? false,
    );
  }

  async getDriverStats(driverProfileId: string): Promise<DriverStats | null> {
    const data = (await getDriverStatsDetailed(
      driverProfileId,
    )) as Partial<DriverDataRecord> | null;

    if (!data) {
      return null;
    }

    return {
      total_rides: normalizeRideCount(data.total_rides),
      total_earnings: await sumCompletedRidePayments(driverProfileId),
      average_rating: normalizeDriverRating(data.rating),
    };
  }

  async getWeeklyEarnings(
    driverProfileId: string,
    weeks: number = 12,
  ): Promise<WeeklyEarning[]> {
    const sinceIso = new Date(
      Date.now() - weeks * 7 * 24 * 60 * 60 * 1000,
    ).toISOString();

    const data = (await getCompletedRidePaymentsByDriver(
      driverProfileId,
      sinceIso,
    )) as DbRideData[];

    if (!data.length) {
      return [];
    }

    const totalsByWeek = new Map<string, number>();
    for (const row of data) {
      const createdAt = new Date(row.created_at);
      if (Number.isNaN(createdAt.getTime())) {
        continue; // linha sem data válida não derruba nem inventa a semana
      }
      const week = createdAt.toISOString().slice(0, 10);
      totalsByWeek.set(
        week,
        Math.round(
          ((totalsByWeek.get(week) ?? 0) +
            resolveFareAmount(row.final_price, row.actual_fare)) *
            100,
        ) / 100,
      );
    }

    return Array.from(totalsByWeek.entries()).map(([week, total]) => ({
      week,
      total,
    }));
  }

  async updateDriverStatus(
    driverProfileId: string,
    isActive: boolean,
  ): Promise<void> {
    await updateDriverOnlineStatus(driverProfileId, isActive);
  }
}

export const driverService = new DriverService();
