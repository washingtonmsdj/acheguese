/**
 * OrdersPage - página de gestão de pedidos.
 */

import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBusinessDashboardContext } from '@/modules/business/dashboard/businessDashboardContext';
import { Helmet } from 'react-helmet-async';
import { AlertTriangle, Package, RefreshCw, Search, Users } from 'lucide-react';
import { formatDistanceToNowStrict } from 'date-fns';
import { ptBR } from '@/shared/utils/dateLocale';
import { useOrders } from '../hooks';
import { OrderCard } from '../components/orders/OrderCard';
import { OrderStatsWidget } from '../components/orders/OrderStatsWidget';
import { buildCustomerOrderHistory } from '../components/orders/customerOrderHistory';
import {
  matchesOrderPaymentFilter,
  type OrderPaymentFilter,
} from '../components/orders/orderPaymentFilter';
import { Button } from '@/shared/components/ui/button';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Badge } from '@/shared/components/ui/badge';
import type { Order, OrderStatus } from '@/modules/business/gastronomy/services/OrderService';
import { businessManagementRoutes } from '@/core/business/utils/businessManagementRoutes';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select';
import { formatBrl } from '../utils/currency';

export default function OrdersPage() {
  const { businessId, businessDataId } = useBusinessDashboardContext();
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = useState<OrderStatus | 'all'>('all');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<OrderPaymentFilter>('all');
  const [customerQuery, setCustomerQuery] = useState('');

  const { orders, isLoading, error, refetch, isRealtimeConnected, lastRealtimeEventAt } = useOrders(
    businessDataId,
    statusFilter !== 'all' ? { status: statusFilter } : undefined,
  );

  const customerRows = useMemo(
    () => buildCustomerOrderHistory(orders ?? []),
    [orders],
  );

  const filteredCustomerRows = useMemo(() => {
    const query = customerQuery.trim().toLowerCase();
    if (!query) return customerRows.slice(0, 8);

    return customerRows
      .filter((customer) =>
        `${customer.name} ${customer.phone}`.toLowerCase().includes(query),
      )
      .slice(0, 12);
  }, [customerRows, customerQuery]);

  const visibleOrders = useMemo(() => {
    if (!orders?.length) return [];
    return orders.filter((order) =>
      matchesOrderPaymentFilter(order, paymentStatusFilter),
    );
  }, [orders, paymentStatusFilter]);

  const handleViewDetails = (order: Order) => {
    navigate(businessManagementRoutes.gastronomyPedidoDetalhe(businessId!, order.id));
  };

  if (!businessId || !businessDataId) {
    return (
      <div className="container max-w-6xl py-8">
        <p className="text-center text-destructive">ID do negócio não encontrado</p>
      </div>
    );
  }

  return (
    <>
      <Helmet>
        <title>Pedidos | Gastronomia</title>
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <div className="container max-w-6xl space-y-6 py-6 sm:space-y-8 sm:py-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="flex items-center gap-3 text-2xl font-bold sm:text-3xl">
              <Package className="h-7 w-7 sm:h-8 sm:w-8" />
              Pedidos
            </h1>
            <p className="mt-2 text-muted-foreground">
              Acompanhe fila, preparo, entrega e finalização dos pedidos.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 ${
                  isRealtimeConnected ? 'border-emerald-300 text-emerald-700' : 'border-amber-300 text-amber-700'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${isRealtimeConnected ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                {isRealtimeConnected ? 'Tempo real ativo' : 'Reconectando tempo real'}
              </span>
              {lastRealtimeEventAt && (
                <span className="text-muted-foreground">
                  Última atualização há{' '}
                  {formatDistanceToNowStrict(new Date(lastRealtimeEventAt), {
                    addSuffix: false,
                    locale: ptBR,
                  })}
                </span>
              )}
            </div>
          </div>
          <Button onClick={() => refetch()} disabled={isLoading} className="w-full sm:w-auto">
            <RefreshCw className={`mr-2 h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            Atualizar
          </Button>
        </div>

        <OrderStatsWidget businessId={businessDataId} />

        {error && (
          <div
            role="alert"
            className="flex flex-col gap-3 rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <p className="flex items-start gap-2 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Não foi possível carregar os pedidos agora.
                {orders?.length
                  ? ' A lista abaixo pode estar desatualizada.'
                  : ' Isso não significa que não há pedidos — tente novamente.'}
              </span>
            </p>
            <Button variant="outline" onClick={() => refetch()} className="min-h-11 shrink-0">
              <RefreshCw className="mr-2 h-4 w-4" />
              Tentar novamente
            </Button>
          </div>
        )}

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-lg">
              <Users className="h-5 w-5" />
              Clientes e histórico rápido
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="relative space-y-2">
              <Label htmlFor="orders-customer-search" className="sr-only">
                Buscar cliente por nome ou telefone
              </Label>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="orders-customer-search"
                className="h-11 pl-9"
                value={customerQuery}
                onChange={(event) => setCustomerQuery(event.target.value)}
                placeholder="Buscar cliente por nome ou telefone"
              />
            </div>

            {filteredCustomerRows.length > 0 ? (
              <div className="grid gap-3 md:grid-cols-2">
                {filteredCustomerRows.map((customer) => (
                  <div key={customer.key} className="rounded-xl border p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{customer.name}</p>
                        <p className="text-sm text-muted-foreground">{customer.phone}</p>
                      </div>
                      <Badge variant="secondary">{customer.totalOrders} pedidos</Badge>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                      <span className="text-muted-foreground">
                        Último pedido há{' '}
                        {formatDistanceToNowStrict(new Date(customer.lastOrderAt), {
                          addSuffix: false,
                          locale: ptBR,
                        })}
                      </span>
                      <span className="font-semibold">{formatBrl(customer.totalSpent)}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                {error && !orders?.length
                  ? 'Histórico de clientes indisponível enquanto os pedidos não carregam.'
                  : 'Nenhum cliente encontrado com esse filtro.'}
              </p>
            )}
          </CardContent>
        </Card>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Select
            value={statusFilter}
            onValueChange={(value) => setStatusFilter(value as OrderStatus | 'all')}
          >
            <SelectTrigger className="h-11 w-full sm:max-w-xs" aria-label="Filtrar pedidos por status">
              <SelectValue placeholder="Filtrar por status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os status</SelectItem>
              <SelectItem value="pending">Pendentes</SelectItem>
              <SelectItem value="confirmed">Confirmados</SelectItem>
              <SelectItem value="preparing">Em preparo</SelectItem>
              <SelectItem value="ready">Prontos</SelectItem>
              <SelectItem value="out_for_delivery">Saiu para entrega</SelectItem>
              <SelectItem value="delivered">Entregues</SelectItem>
              <SelectItem value="completed">Concluídos</SelectItem>
              <SelectItem value="cancelled">Cancelados</SelectItem>
            </SelectContent>
          </Select>
          <Select
            value={paymentStatusFilter}
            onValueChange={(value) => setPaymentStatusFilter(value as OrderPaymentFilter)}
          >
            <SelectTrigger className="h-11 w-full sm:max-w-xs" aria-label="Filtrar pedidos por status de pagamento">
              <SelectValue placeholder="Filtrar por pagamento" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os pagamentos</SelectItem>
              <SelectItem value="pending_payment">Pagamento pendente</SelectItem>
              <SelectItem value="paid">Pagamento confirmado</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {isLoading ? (
          <div className="grid gap-4 md:grid-cols-2" aria-label="Carregando pedidos" role="status" aria-live="polite">
            {[0, 1, 2, 3].map((item) => (
              <div key={item} className="space-y-4 rounded-lg border p-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-5 w-32" />
                    <Skeleton className="h-4 w-48" />
                  </div>
                  <Skeleton className="h-6 w-24" />
                </div>
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-2/3" />
                <div className="flex justify-between pt-2">
                  <Skeleton className="h-8 w-28" />
                  <Skeleton className="h-8 w-24" />
                </div>
              </div>
            ))}
          </div>
        ) : error && !orders?.length ? null : visibleOrders.length > 0 ? (
          <div className="grid gap-4 md:grid-cols-2">
            {visibleOrders.map((order) => (
              <OrderCard
                key={order.id}
                order={order}
                onViewDetails={handleViewDetails}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-lg border-2 border-dashed px-4 py-12 text-center">
            <Package className="mx-auto mb-4 h-12 w-12 text-muted-foreground" />
            <h3 className="mb-2 text-lg font-semibold">Nenhum pedido encontrado</h3>
            <p className="text-muted-foreground">
              {statusFilter !== 'all' || paymentStatusFilter !== 'all'
                ? 'Não há pedidos com este status.'
                : 'Aguardando o primeiro pedido da operação.'}
            </p>
          </div>
        )}
      </div>
    </>
  );
}
