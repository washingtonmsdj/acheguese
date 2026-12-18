import { Briefcase, CheckCircle, Clock, TrendingUp, XCircle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import type { VagaStats } from "@/core/admin/services/AdminVagasService";

type AdminVagasStatsCardsProps = {
  stats?: VagaStats;
};

export function AdminVagasStatsCards({ stats }: AdminVagasStatsCardsProps) {
  // Sem medicao confirmada (carregando/erro) nao existe numero:
  // "—" em vez de zero inventado. Zero so com leitura confirmada.
  const value = (n: number | undefined) => (stats ? (n ?? 0) : "—");
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
            <Briefcase className="h-4 w-4" />
            Total de Vagas
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">{value(stats?.total)}</div>
          <p className="text-xs text-muted-foreground mt-1">
            {value(stats?.published)} publicadas
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
            <CheckCircle className="h-4 w-4" />
            Publicadas
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold text-green-600">{value(stats?.published)}</div>
          <p className="text-xs text-muted-foreground mt-1">
            {stats && stats.total > 0 ? `${Math.round((stats.published / stats.total) * 100)}% do total` : "Sem denominador medido"}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
            <Clock className="h-4 w-4" />
            Em revisão
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold text-yellow-600">{value(stats?.pendingReview)}</div>
          <p className="text-xs text-muted-foreground mt-1">
            Aguardando moderação
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
            <XCircle className="h-4 w-4" />
            Encerradas
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold text-gray-600">{value(stats?.closed)}</div>
          <p className="text-xs text-muted-foreground mt-1">
            Finalizadas
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
            <TrendingUp className="h-4 w-4" />
            Destaques
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold text-blue-600">{value(stats?.destaques)}</div>
          <p className="text-xs text-muted-foreground mt-1">
            Vagas com destaque ativo
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
