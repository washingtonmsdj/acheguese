import React from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import { Progress } from "@/shared/components/ui/progress";
import {
  TrendingUp,
  TrendingDown,
  CheckCircle2,
  XCircle,
  Star,
  AlertTriangle,
} from "lucide-react";
import { useSessionContext } from "@/core/session";
import { profileService } from "@/core/profiles/services";
import { useQuery } from "@tanstack/react-query";
import { mobilityService } from "@/core/mobility/services/MobilityService";
import { ReviewsService } from "@/core/reviews/services/ReviewsService";
import { MOBILITY_QUERY_KEYS, TIMEOUTS } from "@/core/mobility/constants";
import {
  resolveDriverStatsCardModel,
  type DriverStatsCardModel,
} from "./driverStatsCardModel";

function provenId(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== ""
    ? value.trim()
    : null;
}

export function DriverStatsCard() {
  const { activeProfile } = useSessionContext();
  // Estatística de motorista só existe amarrada ao perfil motorista ativo:
  // com outro perfil ativo não se consulta nem se exibe dado de motorista.
  const isDriverProfile = activeProfile?.profileType === "driver";
  const activeProfileId = provenId(activeProfile?.id);
  const activeUserId = provenId(activeProfile?.userId);

  const {
    data: stats,
    isLoading,
    isError,
    refetch,
  } = useQuery<DriverStatsCardModel | null>({
    queryKey: MOBILITY_QUERY_KEYS.driverStats(activeProfileId || ""),
    queryFn: async () => {
      if (!isDriverProfile || !activeProfileId || !activeUserId) return null;

      const driverProfileId = provenId(
        (await profileService.getProfileByType(activeUserId, "driver"))?.id,
      );
      if (!driverProfileId) return null;

      const driverData =
        await mobilityService.getDriverStatsDetailed(driverProfileId);
      if (!driverData) return null;

      // Contagem de avaliações desconhecida não derruba as estatísticas
      // provadas nem vira "ainda sem avaliações": fica desconhecida.
      let reviewCount: unknown = null;
      try {
        reviewCount = await ReviewsService.getReviewCount(
          driverProfileId,
          "driver" as never,
        );
      } catch {
        reviewCount = null;
      }

      return resolveDriverStatsCardModel(driverData, reviewCount);
    },
    enabled: isDriverProfile && !!activeProfileId && !!activeUserId,
    staleTime: TIMEOUTS.CACHE_STALE_TIME_LONG,
  });

  if (isDriverProfile && isLoading) {
    return (
      <Card>
        <CardContent className="p-6">
          <div className="animate-pulse space-y-4">
            <div className="h-4 bg-gray-200 rounded w-3/4" />
            <div className="h-4 bg-gray-200 rounded w-1/2" />
          </div>
        </CardContent>
      </Card>
    );
  }

  if (isError) {
    return (
      <Card>
        <CardContent className="space-y-3 p-6">
          <p className="text-sm text-destructive">
            Não foi possível carregar as estatísticas
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void refetch()}
          >
            Tentar novamente
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!stats) {
    return (
      <Card>
        <CardContent className="p-6">
          <p className="text-sm text-muted-foreground">
            Estatísticas não disponíveis
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Estatísticas do motorista</CardTitle>
        <CardDescription>Desempenho recente</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">Corridas concluídas</span>
          <span className="font-semibold">{stats.completedRides ?? "—"}</span>
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">Taxa de conclusão</span>
            <span className="font-semibold">
              {stats.completionRate !== null
                ? `${stats.completionRate.toFixed(0)}%`
                : "—"}
            </span>
          </div>
          {stats.completionRate !== null ? (
            <Progress value={stats.completionRate} />
          ) : null}
        </div>
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">Cancelamentos</span>
          <span className="font-semibold">{stats.cancelledRides ?? "—"}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">Avaliação</span>
          <span className="flex items-center gap-1 font-semibold">
            <Star className="h-4 w-4 fill-current" aria-hidden="true" />
            {stats.rating !== null ? stats.rating.toFixed(1) : "—"}
          </span>
        </div>
        {stats.completionRate !== null ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            {stats.completionRate >= 85 ? (
              <TrendingUp className="h-4 w-4" aria-hidden="true" />
            ) : (
              <TrendingDown className="h-4 w-4" aria-hidden="true" />
            )}
            <span>
              {stats.completionRate >= 85
                ? "Boa taxa de conclusão"
                : "A taxa de conclusão pode melhorar"}
            </span>
          </div>
        ) : null}
        {stats.cancellationRate !== null && stats.cancellationRate > 15 ? (
          <div className="flex items-center gap-2 text-sm text-destructive">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            <span>Taxa de cancelamento elevada</span>
          </div>
        ) : null}
        {stats.totalRatings === null ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <XCircle className="h-4 w-4" aria-hidden="true" />
            <span>Avaliações não informadas</span>
          </div>
        ) : stats.totalRatings > 0 ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>{stats.totalRatings} avaliações</span>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <XCircle className="h-4 w-4" aria-hidden="true" />
            <span>Ainda sem avaliações</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
