import React from "react";
import { Users, Star, TrendingUp, Shield, AlertCircle, RefreshCw } from "lucide-react";
import { StatCard } from "./stats/StatCard";
import { useReputationStats } from "@/core/admin/hooks/useReputationStats";

export function ReputationStats() {
  const { stats, loading, error, refetch } = useReputationStats();

  if (loading && !stats) {
    return <div className="text-center p-8">Carregando...</div>;
  }

  if (!stats) {
    return (
      <div className="flex flex-col items-center justify-center py-12 space-y-3">
        <AlertCircle className="h-8 w-8 text-destructive" />
        <p className="text-sm text-muted-foreground">
          Erro ao carregar estatísticas de reputação.
        </p>
        <button
          onClick={() => void refetch()}
          className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors"
        >
          <RefreshCw className="h-4 w-4" />
          Tentar novamente
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {error ? (
        <p className="text-sm text-destructive">
          Falha ao atualizar; exibindo a última leitura confirmada. {error.message}
        </p>
      ) : null}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <StatCard
          label="Total Passageiros"
          value={stats.totalPassengers}
          icon={Users}
          color="text-blue-500"
        />
        <StatCard
          label="Rating Médio Passageiros"
          value={
            stats.avgPassengerRating == null
              ? "N/A"
              : stats.avgPassengerRating.toFixed(2)
          }
          icon={Star}
          color="text-yellow-500"
        />
        <StatCard
          label="Perfis Verificados"
          value={stats.verifiedProfiles}
          icon={Shield}
          color="text-emerald-500"
        />
        <StatCard
          label="Total Motoristas"
          value={stats.totalDrivers}
          icon={Users}
          color="text-green-500"
        />
        <StatCard
          label="Rating Médio Motoristas"
          value={
            stats.avgDriverRating == null ? "N/A" : stats.avgDriverRating.toFixed(2)
          }
          icon={Star}
          color="text-yellow-500"
        />
        <StatCard
          label="Motoristas Suspensos"
          value={stats.suspendedDrivers}
          icon={TrendingUp}
          color="text-red-500"
        />
      </div>
    </div>
  );
}
