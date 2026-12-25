/**
 * BusinessOrdersPanel - Tela de pedidos da empresa: lista + detalhe.
 *
 * Lista os pedidos da empresa (useBusinessOrders) com filtro
 * Todas/Abertas/Concluidas e, no detalhe do pedido selecionado,
 * mostra o resumo honesto (businessOrderView) e o acompanhamento da
 * entrega (BusinessOrderDeliveryTrackingCard, onda entregas-3).
 * Estados vazios sao declarados: empresa sem pedidos, filtro sem
 * resultado e pedido sem entrega vinculada nunca inventam conteudo.
 */

import { useMemo, useState } from "react";
import { Package } from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { formatBrl } from "@/shared/utils/currency";
import {
  filterBusinessOrders,
  type BusinessOrderFilter,
  type BusinessOrderListItem,
} from "@/core/mobility/delivery/services/businessOrderView";
import { BusinessOrderDeliveryTrackingCard } from "./BusinessOrderDeliveryTrackingCard";
import { useBusinessOrderDeliveryTracking } from "../hooks/useBusinessOrderDeliveryTracking";

const FILTERS: { value: BusinessOrderFilter; label: string }[] = [
  { value: "all", label: "Todas" },
  { value: "open", label: "Abertas" },
  { value: "done", label: "Concluídas" },
];

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function BusinessOrderDetail({ order }: { order: BusinessOrderListItem }) {
  const tracking = useBusinessOrderDeliveryTracking(order.id);

  return (
    <div className="space-y-3">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Pedido #{order.shortId}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <div aria-live="polite">
            <Badge variant={order.isOpen ? "default" : "secondary"}>
              {order.logisticsLabel}
            </Badge>{" "}
            <Badge variant="outline">{order.financialLabel}</Badge>
          </div>
          {formatDateTime(order.createdAt) ? (
            <p className="text-sm text-muted-foreground">
              Feito em {formatDateTime(order.createdAt)}
            </p>
          ) : null}
          <p className="text-sm">
            {order.itemCount === 1
              ? "1 item"
              : `${order.itemCount} itens`}
          </p>
          {order.total !== null ? (
            <p className="text-sm font-medium">
              Total: {formatBrl(order.total)}
            </p>
          ) : null}
        </CardContent>
      </Card>

      <BusinessOrderDeliveryTrackingCard
        ride={tracking.ride}
        isLoading={tracking.isLoading}
        isError={tracking.isError}
      />
    </div>
  );
}

export interface BusinessOrdersPanelProps {
  orders: BusinessOrderListItem[];
  /** Lista provadamente parcial (ha pedidos alem do teto carregado). */
  isTruncated?: boolean;
  isLoading?: boolean;
  isError?: boolean;
}

export function BusinessOrdersPanel({
  orders,
  isTruncated = false,
  isLoading = false,
  isError = false,
}: BusinessOrdersPanelProps) {
  const [filter, setFilter] = useState<BusinessOrderFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const visible = useMemo(
    () => filterBusinessOrders(orders, filter),
    [orders, filter],
  );
  const selected =
    visible.find((order) => order.id === selectedId) ?? visible[0] ?? null;

  return (
    <section aria-label="Pedidos da empresa" className="space-y-3">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar pedidos">
        {FILTERS.map((item) => (
          <Button
            key={item.value}
            type="button"
            size="sm"
            variant={filter === item.value ? "default" : "outline"}
            aria-pressed={filter === item.value}
            className="min-h-[44px]"
            onClick={() => setFilter(item.value)}
          >
            {item.label}
          </Button>
        ))}
      </div>

      {!isLoading && !isError && isTruncated && orders.length > 0 ? (
        <p className="text-sm text-muted-foreground" role="status">
          Mostrando os {orders.length} pedidos mais recentes. Há pedidos
          mais antigos fora desta lista.
        </p>
      ) : null}

      {isLoading ? (
        <p className="text-sm text-muted-foreground" role="status">
          Carregando pedidos...
        </p>
      ) : isError ? (
        <p className="text-sm text-destructive" role="alert">
          Não foi possível carregar os pedidos da empresa. Tente novamente.
        </p>
      ) : orders.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Package className="h-4 w-4 shrink-0" aria-hidden />
          Nenhum pedido da empresa ainda.
        </p>
      ) : visible.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {isTruncated
            ? `Nenhum pedido neste filtro entre os ${orders.length} mais recentes carregados.`
            : "Nenhum pedido neste filtro."}
        </p>
      ) : (
        <div className="grid gap-3 md:grid-cols-[1fr_1.2fr]">
          <ul className="space-y-2">
            {visible.map((order) => (
              <li key={order.id}>
                <Button
                  type="button"
                  variant={selected?.id === order.id ? "default" : "outline"}
                  aria-pressed={selected?.id === order.id}
                  className="min-h-[44px] w-full justify-between"
                  onClick={() => setSelectedId(order.id)}
                >
                  <span>#{order.shortId}</span>
                  <span>{order.logisticsLabel}</span>
                  {order.total !== null ? (
                    <span>{formatBrl(order.total)}</span>
                  ) : null}
                </Button>
              </li>
            ))}
          </ul>

          {selected ? <BusinessOrderDetail order={selected} /> : null}
        </div>
      )}
    </section>
  );
}
