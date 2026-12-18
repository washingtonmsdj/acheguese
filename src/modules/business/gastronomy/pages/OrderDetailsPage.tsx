/**
 * OrderDetailsPage - detalhes do pedido com rastreamento e timeline operacional.
 */

import { useParams, useNavigate } from 'react-router-dom';
import { useOptionalBusinessDashboardContext } from '@/modules/business/dashboard/businessDashboardContext';
import { Helmet } from 'react-helmet-async';
import { format, parseISO } from 'date-fns';
import { ptBR } from '@/shared/utils/dateLocale';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  MapPin,
  Package,
  Phone,
  User,
} from 'lucide-react';
import { useOrderDetails } from '../hooks';
import type { OrderWithItems } from '../services/OrderService';
import { OrderStatusBadge } from '../components/orders/OrderStatusBadge';
import { OrderTrackingCard } from '../components/orders/OrderTrackingCard';
import { OrderOperationsPanel } from '../components/orders/OrderOperationsPanel';
import { OrderTrustFeedbackPanel } from '../components/orders/OrderTrustFeedbackPanel';
import { OrderPublicReviewPanel } from '../components/orders/OrderPublicReviewPanel';
import OrderTrackingSurface from './OrderTrackingSurface';
import { Button } from '@/shared/components/ui/button';
import { Badge } from '@/shared/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Separator } from '@/shared/components/ui/separator';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { businessManagementRoutes } from '@/core/business/utils/businessManagementRoutes';
import { GastronomyUrlService } from '@/core/verticals/gastronomy/services/GastronomyUrlService';
import { buildTelUrl } from '@/shared/utils/contactLinks';
import { formatBrl } from '../utils/currency';

const ORDER_TYPE_LABELS = {
  pickup: 'Retirada',
  delivery: 'Entrega',
  dine_in: 'Consumo local',
};

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  pix: 'PIX na entrega/retirada',
  card_on_delivery: 'Cartão na entrega/retirada',
  debit_card: 'Cartão de débito',
  credit_card: 'Cartão de crédito',
  cash: 'Dinheiro na entrega/retirada',
  online: 'Pagamento online',
  payment_link: 'Link de pagamento',
};

const PAYMENT_STATUS_LABELS: Record<string, string> = {
  pending_payment: 'Pendente',
  paid: 'Pago',
  not_applicable: 'Não aplicável',
  refunded: 'Reembolsado',
  partially_refunded: 'Parcialmente reembolsado',
};

const ORDER_STATUS_LABELS: Record<string, string> = {
  pending: 'Pendente',
  confirmed: 'Confirmado',
  preparing: 'Em preparo',
  ready: 'Pronto',
  out_for_delivery: 'Saiu para entrega',
  delivered: 'Entregue',
  completed: 'Concluído',
  cancelled: 'Cancelado',
};

function formatDateTime(value: string) {
  return format(parseISO(value), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR });
}

function resolvePaymentOperationalHint(paymentMethod: string | null): string {
  if (paymentMethod === 'payment_link') {
    return 'Envie o link ao cliente e confirme manualmente o recebimento antes de liberar entrega.';
  }
  if (paymentMethod === 'pix') {
    return 'Confirme o recebimento do PIX antes de liberar o pedido para expedição.';
  }
  if (paymentMethod === 'cash') {
    return 'Validar troco quando informado nas observações do pedido.';
  }
  if (paymentMethod === 'card_on_delivery') {
    return 'Garantir disponibilidade de maquineta no momento da entrega ou retirada.';
  }
  return 'Pagamento realizado diretamente com o estabelecimento.';
}

function resolveTimelineTitle(event: OrderWithItems['status_history'][number]): string {
  if (event.to_financial_status || event.from_financial_status) {
    const fromFinancial = event.from_financial_status
      ? PAYMENT_STATUS_LABELS[event.from_financial_status] ?? event.from_financial_status
      : 'Não definido';
    const toFinancial = event.to_financial_status
      ? PAYMENT_STATUS_LABELS[event.to_financial_status] ?? event.to_financial_status
      : 'Não definido';
    return `Pagamento: ${fromFinancial} -> ${toFinancial}`;
  }

  const fromStatus = event.from_status
    ? ORDER_STATUS_LABELS[event.from_status] ?? event.from_status
    : null;
  const toStatus = event.to_status
    ? ORDER_STATUS_LABELS[event.to_status] ?? event.to_status
    : 'Atualização operacional';

  return fromStatus ? `${fromStatus} -> ${toStatus}` : toStatus;
}

export default function OrderDetailsPage() {
  return <OrderDetailsDataPage />;
}

function OrderDetailsDataPage() {
  const { businessId, orderId } = useParams<{ businessId: string; orderId: string }>();
  const dashboardContext = useOptionalBusinessDashboardContext();
  const navigate = useNavigate();
  const { order, isLoading, error, refetch, isRealtimeConnected } =
    useOrderDetails(orderId!);
  const proof = order?.proof_of_delivery;

  if (!orderId) {
    return (
      <div className="container max-w-6xl py-8">
        <p className="text-center text-destructive">Parâmetros inválidos</p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="container max-w-6xl space-y-6 py-8">
        <Skeleton className="h-12 w-72" />
        <div className="grid gap-6 md:grid-cols-2">
          <Skeleton className="h-48" />
          <Skeleton className="h-48" />
          <Skeleton className="h-56" />
          <Skeleton className="h-56" />
        </div>
      </div>
    );
  }

  // Erro de leitura nao e pedido inexistente.
  if (error && !order) {
    return (
      <div className="container max-w-6xl py-8">
        <div className="mx-auto max-w-md space-y-4 text-center" role="alert">
          <p className="font-semibold text-destructive">
            Não foi possível carregar o pedido
          </p>
          <p className="text-sm text-muted-foreground">
            Isso não significa que o pedido não exista. Tente carregar
            novamente.
          </p>
          <Button type="button" onClick={() => void refetch()}>
            Tentar novamente
          </Button>
        </div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="container max-w-6xl py-8">
        <p className="text-center text-destructive">Pedido não encontrado</p>
      </div>
    );
  }

  if (!businessId) {
    return <OrderTrackingSurface order={order} />;
  }

  const isBusinessRoute = Boolean(businessId);
  const routeBusinessId = dashboardContext?.businessId ?? businessId;
  const businessDataId = dashboardContext?.businessDataId ?? order.business_id;
  const backTarget = isBusinessRoute && routeBusinessId
    ? businessManagementRoutes.gastronomyPedidos(routeBusinessId)
    : GastronomyUrlService.getHomeUrl();

  return (
    <>
      <Helmet>
        <title>Pedido #{order.order_number} | Gastronomia</title>
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <div className="container max-w-6xl space-y-6 py-6 sm:py-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <Button
            variant="ghost"
            size="icon" className="h-11 w-11"
            onClick={() => navigate(backTarget)}
            aria-label="Voltar para pedidos"
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>

          <div className="min-w-0 flex-1">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <h1 className="text-2xl font-bold sm:text-3xl">Pedido #{order.order_number}</h1>
              <OrderStatusBadge status={order.status} />
            </div>
            <p className="mt-1 text-muted-foreground">
              {format(parseISO(order.created_at), "dd 'de' MMMM 'de' yyyy 'às' HH:mm", {
                locale: ptBR,
              })}
            </p>
            {isBusinessRoute && (
              <span
                className={`mt-2 inline-flex items-center gap-1 rounded-full border px-2 py-1 text-xs ${
                  isRealtimeConnected ? 'border-emerald-300 text-emerald-700' : 'border-amber-300 text-amber-700'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${isRealtimeConnected ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                {isRealtimeConnected ? 'Timeline em tempo real' : 'Reconectando timeline'}
              </span>
            )}
          </div>

          <div className="sm:text-right">
            <p className="text-2xl font-bold sm:text-3xl">{formatBrl(order.total)}</p>
            <p className="text-sm text-muted-foreground">{ORDER_TYPE_LABELS[order.order_type]}</p>
          </div>
        </div>

        {order.order_type === 'delivery' && <OrderTrackingCard order={order} />}

        {isBusinessRoute && (
          <>
            <OrderOperationsPanel order={order} businessId={businessDataId} />
            <OrderTrustFeedbackPanel order={order} />
          </>
        )}

        <OrderPublicReviewPanel order={order} />

        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <User className="h-5 w-5" />
                Cliente
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <p className="text-sm text-muted-foreground">Nome</p>
                <p className="font-medium">{order.customer_name || 'Cliente não informado'}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Telefone</p>
                {order.customer_phone ? (
                  <a
                    href={buildTelUrl(order.customer_phone) ?? undefined}
                    className="flex items-center gap-1 font-medium text-primary hover:underline"
                  >
                    <Phone className="h-4 w-4" />
                    {order.customer_phone}
                  </a>
                ) : (
                  <p className="font-medium text-muted-foreground">Não informado</p>
                )}
              </div>
            </CardContent>
          </Card>

          {order.order_type === 'delivery' && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <MapPin className="h-5 w-5" />
                  Entrega
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {order.delivery_address ? (
                  <>
                    <p className="font-medium">{order.delivery_address}</p>
                    {order.delivery_complement && (
                      <p className="break-words text-sm text-muted-foreground">{order.delivery_complement}</p>
                    )}
                    {(order.delivery_neighborhood || order.delivery_city || order.delivery_state) && (
                      <p className="break-words text-sm text-muted-foreground">
                        {[order.delivery_neighborhood, order.delivery_city].filter(Boolean).join(' - ')}
                        {order.delivery_state ? `/${order.delivery_state}` : ''}
                      </p>
                    )}
                    {order.delivery_zipcode && (
                      <p className="text-sm text-muted-foreground">CEP: {order.delivery_zipcode}</p>
                    )}
                  </>
                ) : (
                  <p className="break-words text-sm text-muted-foreground">
                    Endereço completo ainda não está disponível no pedido. O SSOT deve receber o snapshot do endereço formatado no checkout.
                  </p>
                )}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CreditCard className="h-5 w-5" />
                Pagamento
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <p className="text-sm text-muted-foreground">Método</p>
                <p className="font-medium">
                  {order.payment_method
                    ? PAYMENT_METHOD_LABELS[order.payment_method] ?? order.payment_method
                    : 'Não informado'}
                </p>
                {order.payment_method === 'payment_link' && (
                  <Badge variant="outline" className="mt-2">
                    Link opcional habilitado pela loja
                  </Badge>
                )}
                <p className="mt-2 text-sm text-muted-foreground">
                  {resolvePaymentOperationalHint(order.payment_method)}
                </p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Status financeiro</p>
                <p className="font-medium">
                  {PAYMENT_STATUS_LABELS[order.payment_status] ?? order.payment_status}
                </p>
              </div>
              <Separator />
              <div className="space-y-2">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Subtotal</span>
                  <span className="font-medium">{formatBrl(order.subtotal)}</span>
                </div>
                {order.delivery_fee > 0 && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Taxa de entrega</span>
                    <span className="font-medium">{formatBrl(order.delivery_fee)}</span>
                  </div>
                )}
                {order.discount > 0 && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Desconto</span>
                    <span className="font-medium text-green-600">{formatBrl(-order.discount)}</span>
                  </div>
                )}
                <Separator />
                <div className="flex justify-between text-lg font-bold">
                  <span>Total</span>
                  <span>{formatBrl(order.total)}</span>
                </div>
              </div>
              {(order.delivery_courier_cost !== null || order.delivery_margin !== null) && (
                <>
                  <Separator />
                  <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Indicadores logísticos
                    </p>
                    {order.delivery_courier_cost !== null && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Custo logistico da entrega</span>
                        <span className="font-medium">{formatBrl(order.delivery_courier_cost)}</span>
                      </div>
                    )}
                    {order.delivery_margin !== null && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Margem da taxa de entrega</span>
                        <span className={`font-medium ${order.delivery_margin >= 0 ? 'text-emerald-600' : 'text-destructive'}`}>
                          {formatBrl(order.delivery_margin)}
                        </span>
                      </div>
                    )}
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Clock className="h-5 w-5" />
                Horários
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <p className="text-sm text-muted-foreground">Pedido criado</p>
                <p className="font-medium">{formatDateTime(order.created_at)}</p>
              </div>
              {order.confirmed_at && (
                <div>
                  <p className="text-sm text-muted-foreground">Confirmado</p>
                  <p className="font-medium">{formatDateTime(order.confirmed_at)}</p>
                </div>
              )}
              {order.preparing_at && (
                <div>
                  <p className="text-sm text-muted-foreground">Em preparo</p>
                  <p className="font-medium">{formatDateTime(order.preparing_at)}</p>
                </div>
              )}
              {order.ready_at && (
                <div>
                  <p className="text-sm text-muted-foreground">Pronto</p>
                  <p className="font-medium">{formatDateTime(order.ready_at)}</p>
                </div>
              )}
              {order.out_for_delivery_at && (
                <div>
                  <p className="text-sm text-muted-foreground">Saiu para entrega</p>
                  <p className="font-medium">{formatDateTime(order.out_for_delivery_at)}</p>
                </div>
              )}
              {order.delivered_at && (
                <div>
                  <p className="text-sm text-muted-foreground">Entregue</p>
                  <p className="font-medium">{formatDateTime(order.delivered_at)}</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {order.status_history.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Clock className="h-5 w-5" />
                Linha do tempo
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {order.status_history.map((event) => (
                <div key={event.id} className="flex gap-3 rounded-lg border p-3">
                  <div className="mt-1 h-2.5 w-2.5 rounded-full bg-primary" />
                  <div className="min-w-0">
                    <p className="font-medium">{resolveTimelineTitle(event)}</p>
                    <p className="text-sm text-muted-foreground">{formatDateTime(event.created_at)}</p>
                    {event.changed_by && (
                      <p className="text-xs text-muted-foreground">
                        Ator: {event.changed_by.slice(0, 8)}
                      </p>
                    )}
                    {event.notes && <p className="mt-1 whitespace-pre-wrap break-words text-sm">{event.notes}</p>}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {proof && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                Comprovante de entrega
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 text-sm md:grid-cols-2">
              {proof.code && (
                <div>
                  <p className="text-muted-foreground">Código</p>
                  <p className="font-medium">{proof.code}</p>
                </div>
              )}
              {proof.signed_at && (
                <div>
                  <p className="text-muted-foreground">Confirmado em</p>
                  <p className="font-medium">{formatDateTime(proof.signed_at)}</p>
                </div>
              )}
              {proof.observation && (
                <div className="md:col-span-2">
                  <p className="text-muted-foreground">Observação</p>
                  <p className="font-medium whitespace-pre-wrap break-words">{proof.observation}</p>
                </div>
              )}
              {proof.photo_url && (
                <div className="md:col-span-2">
                  <p className="mb-2 text-muted-foreground">Foto</p>
                  <img
                    src={proof.photo_url}
                    alt="Comprovante de entrega"
                    className="max-h-72 rounded-lg border object-cover"
                  />
                </div>
              )}
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Package className="h-5 w-5" />
              Itens do pedido
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {order.items?.map((item, index) => (
                <div key={item.id ?? index} className="flex items-start justify-between gap-4 border-b pb-4 last:border-0 last:pb-0">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start gap-2">
                      <span className="font-medium text-muted-foreground">{item.quantity}x</span>
                      <div>
                        <p className="font-medium">{item.name}</p>
                        {item.notes && (
                          <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground">{item.notes}</p>
                        )}
                      </div>
                    </div>
                  </div>
                  <p className="whitespace-nowrap font-medium">{formatBrl(item.total)}</p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {order.notes && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5" />
                Observações
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="whitespace-pre-wrap break-words text-muted-foreground">{order.notes}</p>
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}
