/**
 * OrderStatsWidget - Widget com estatisticas de pedidos
 */

import { useOrderStats } from '../../hooks';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { AlertTriangle, Package, Clock, CheckCircle, XCircle, TrendingUp, DollarSign, RefreshCw } from 'lucide-react';
import { Button } from '@/shared/components/ui/button';
import { formatBrl } from '../../utils/currency';

interface OrderStatsWidgetProps {
  businessId: string;
  dateFrom?: string;
  dateTo?: string;
}

export function OrderStatsWidget({ businessId, dateFrom, dateTo }: OrderStatsWidgetProps) {
  const {
    stats,
    isLoading,
    error,
    refetch,
    totalOrders,
    pendingOrders,
    completedOrders,
    cancelledOrders,
    totalRevenue,
    averageOrderValue,
  } = useOrderStats(businessId, dateFrom, dateTo);

  // Erro de leitura nao e operacao zerada: sem estatistica provada, nao
  // exibir 0 pedidos / R$ 0 como se fossem numeros reais.
  if (error && !stats) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Estatisticas de pedidos</CardTitle>
        </CardHeader>
        <CardContent>
          <div role="alert" className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-start gap-2 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Não foi possível carregar as estatísticas agora. Os números não estão zerados — estão indisponíveis.</span>
            </p>
            <Button variant="outline" onClick={() => refetch()} className="min-h-11 shrink-0">
              <RefreshCw className="mr-2 h-4 w-4" />
              Tentar novamente
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (isLoading) {
    return (
      <Card>
        <CardContent className="py-8">
          <p className="text-center text-muted-foreground">Carregando estatisticas...</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Estatisticas de pedidos</CardTitle>
      </CardHeader>
      <CardContent>
        {error && (
          <p role="alert" className="mb-3 text-sm text-destructive">
            Não foi possível atualizar as estatísticas; os números abaixo podem estar desatualizados.
          </p>
        )}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          <div className="space-y-1 rounded-xl border bg-muted/30 p-3">
            <p className="text-sm text-muted-foreground flex items-center gap-1">
              <Package className="w-3 h-3" />
              Total
            </p>
            <p className="text-xl font-bold sm:text-2xl">{totalOrders}</p>
          </div>

          <div className="space-y-1 rounded-xl border bg-muted/30 p-3">
            <p className="text-sm text-muted-foreground flex items-center gap-1">
              <Clock className="w-3 h-3" />
              Pendentes
            </p>
            <p className="text-xl font-bold text-yellow-600 sm:text-2xl">{pendingOrders}</p>
          </div>

          <div className="space-y-1 rounded-xl border bg-muted/30 p-3">
            <p className="text-sm text-muted-foreground flex items-center gap-1">
              <CheckCircle className="w-3 h-3" />
              Concluidos
            </p>
            <p className="text-xl font-bold text-green-600 sm:text-2xl">{completedOrders}</p>
          </div>

          <div className="space-y-1 rounded-xl border bg-muted/30 p-3">
            <p className="text-sm text-muted-foreground flex items-center gap-1">
              <XCircle className="w-3 h-3" />
              Cancelados
            </p>
            <p className="text-xl font-bold text-red-600 sm:text-2xl">{cancelledOrders}</p>
          </div>

          <div className="space-y-1 rounded-xl border bg-muted/30 p-3">
            <p className="text-sm text-muted-foreground flex items-center gap-1">
              <DollarSign className="w-3 h-3" />
              Receita
            </p>
            <p className="text-xl font-bold sm:text-2xl">{formatBrl(totalRevenue)}</p>
          </div>

          <div className="space-y-1 rounded-xl border bg-muted/30 p-3">
            <p className="text-sm text-muted-foreground flex items-center gap-1">
              <TrendingUp className="w-3 h-3" />
              Ticket medio
            </p>
            <p className="text-xl font-bold sm:text-2xl">{formatBrl(averageOrderValue)}</p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
