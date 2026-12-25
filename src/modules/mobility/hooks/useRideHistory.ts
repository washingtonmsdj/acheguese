import { useQuery } from "@tanstack/react-query";
import { parseFareMoney, sumFareAmounts } from "@/core/mobility/services/fareMoney";
import { getUserRideHistory } from "@/core/mobility/services/mobility.queries";
import {
  isCancelledRideStatus,
  isClosedRideStatus,
} from "@/core/mobility/core/RideLifecycleStatus";
import { useAuth } from "@/core/auth";
import {
  RIDE_MODE,
  RIDE_STATUS,
  MOBILITY_QUERY_KEYS,
} from "@/core/mobility/constants";
import type { RideRequest } from "@/core/mobility/types/types";

export interface RideHistoryItem {
  id: string;
  origin: string;
  destination: string;
  status: string;
  // null = sem preco provado (SSOT fareMoney); nunca R$ 0,00 inventado.
  price: number | null;
  final_price: number | null;
  // null = ride_mode ausente/desconhecido; nunca "viagem" presumida.
  type: RideHistoryType | null;
  created_at: string;
  driver_name?: string;
  driver?: { name: string; avatar_url: string | null };
  passenger?: { name: string; avatar_url: string | null };
  rating?: number;
}

export type RideHistoryType = "viagem" | "entrega";

export interface RideHistoryFilters {
  status?: string;
  type?: RideHistoryType;
  dateFrom?: string;
  dateTo?: string;
}

interface RideHistoryResult {
  rides: RideHistoryItem[];
  stats: {
    total: number;
    completed: number;
    cancelled: number;
    totalSpent: number;
  };
}

function matchesStatusFilter(ride: RideRequest, status?: string): boolean {
  if (!status) return true;
  if (status === RIDE_STATUS.CANCELLED) {
    return isCancelledRideStatus(ride.status);
  }
  return ride.status === status;
}

function rideHistoryType(ride: RideRequest): RideHistoryType | null {
  if (ride.ride_mode === RIDE_MODE.MOTOBOY) return "entrega";
  if (ride.ride_mode === RIDE_MODE.RIDE) return "viagem";
  return null;
}

function toHistoryItem(ride: RideRequest): RideHistoryItem {
  return {
    id: ride.id,
    origin: ride.origin_address || "",
    destination: ride.destination_address || "",
    status: ride.status,
    price: parseFareMoney(ride.estimated_price),
    final_price: parseFareMoney(ride.final_price),
    type: rideHistoryType(ride),
    created_at: ride.created_at,
    driver_name: undefined,
    driver: undefined,
    passenger: undefined,
    rating: undefined,
  };
}

export function useRideHistory(
  filters?: RideHistoryFilters,
  page?: number,
  pageSize?: number,
) {
  const { user } = useAuth();
  const queryFilters = filters
    ? ({
        status: filters.status,
        type: filters.type,
        dateFrom: filters.dateFrom,
        dateTo: filters.dateTo,
      } satisfies Record<string, unknown>)
    : undefined;

  const { data, isLoading, isError, error, refetch } = useQuery<RideHistoryResult>({
    queryKey: MOBILITY_QUERY_KEYS.rideHistory(
      user?.id || "",
      queryFilters,
      page,
    ),
    queryFn: async () => {
      if (!user) {
        return {
          rides: [],
          stats: { total: 0, completed: 0, cancelled: 0, totalSpent: 0 },
        };
      }

      // Recorte de encerradas feito no servidor (getUserRideHistory,
      // onda entregas-17); o filtro fail-closed abaixo segue como defesa.
      const allRides = await getUserRideHistory(user.id);
      let filteredRides = allRides.filter(
        (ride) =>
          isClosedRideStatus(ride.status) &&
          matchesStatusFilter(ride, filters?.status) &&
          // Tipo desconhecido nao entra em nenhum recorte de tipo.
          (!filters?.type || rideHistoryType(ride) === filters.type),
      );

      if (filters?.dateFrom) {
        const from = Date.parse(filters.dateFrom);
        if (Number.isFinite(from)) {
          filteredRides = filteredRides.filter(
            (ride) => Date.parse(ride.created_at) >= from,
          );
        }
      }

      if (filters?.dateTo) {
        const to = Date.parse(`${filters.dateTo}T23:59:59.999`);
        if (Number.isFinite(to)) {
          filteredRides = filteredRides.filter(
            (ride) => Date.parse(ride.created_at) <= to,
          );
        }
      }

      const stats = {
        total: filteredRides.length,
        completed: filteredRides.filter(
          (ride) => ride.status === RIDE_STATUS.COMPLETED,
        ).length,
        cancelled: filteredRides.filter((ride) =>
          isCancelledRideStatus(ride.status),
        ).length,
        totalSpent: sumFareAmounts(
          filteredRides.filter((ride) => ride.status === RIDE_STATUS.COMPLETED),
        ),
      };

      let visibleRides = filteredRides;
      if (pageSize) {
        const pageNumber = Math.max(page ?? 1, 1);
        const start = (pageNumber - 1) * pageSize;
        visibleRides = filteredRides.slice(start, start + pageSize);
      }

      return {
        rides: visibleRides.map(toHistoryItem),
        stats,
      };
    },
    enabled: Boolean(user),
  });

  // Erro nunca vira historico vazio/stats zeradas: o consumidor decide o
  // estado de erro a partir de isError/error e pode tentar de novo.
  return {
    rides: data?.rides || [],
    stats: data?.stats,
    isLoading,
    isError,
    error,
    refetch,
  };
}
