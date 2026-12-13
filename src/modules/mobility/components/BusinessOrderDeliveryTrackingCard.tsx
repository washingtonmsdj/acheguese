/**
 * BusinessOrderDeliveryTrackingCard - Tela de tracking da entrega de
 * um pedido de empresa.
 *
 * Apresentacional: recebe o snapshot da entrega (SSOT
 * OrderDeliveryLinkService) e renderiza o view model honesto de
 * orderDeliveryTrackingView — status fora do contrato nao ganha
 * rotulo inventado, preco sujo nao e exibido, sem entrega vinculada o
 * estado e declarado, nunca uma entrega de outro contexto.
 */

import { Bike, CheckCircle2, MapPin, Package } from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { formatBrl } from "@/shared/utils/currency";
import { resolveOrderDeliveryTrackingView } from "@/core/mobility/delivery/services/orderDeliveryTrackingView";
import type { OrderDeliveryLinkRide } from "@/core/mobility/delivery/services/OrderDeliveryLinkReadService";

export interface BusinessOrderDeliveryTrackingCardProps {
  ride: OrderDeliveryLinkRide | null;
  isLoading?: boolean;
  isError?: boolean;
}

export function BusinessOrderDeliveryTrackingCard({
  ride,
  isLoading = false,
  isError = false,
}: BusinessOrderDeliveryTrackingCardProps) {
  const view = resolveOrderDeliveryTrackingView(ride);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Package className="h-5 w-5" aria-hidden />
          Entrega do pedido
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {isLoading ? (
          <p className="text-sm text-muted-foreground" role="status">
            Carregando entrega...
          </p>
        ) : isError ? (
          <p className="text-sm text-destructive" role="alert">
            Não foi possível carregar a entrega deste pedido. Tente novamente.
          </p>
        ) : !view ? (
          <p className="text-sm text-muted-foreground">
            Nenhuma entrega vinculada a este pedido ainda.
          </p>
        ) : (
          <>
            <div aria-live="polite">
              <Badge variant={view.isClosed || view.isDelivered ? "secondary" : "default"}>
                {view.statusLabel}
              </Badge>
            </div>

            {view.origin ? (
              <p className="flex items-start gap-2 text-sm">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span>
                  <span className="font-medium">Coleta:</span> {view.origin}
                </span>
              </p>
            ) : null}

            {view.destination ? (
              <p className="flex items-start gap-2 text-sm">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span>
                  <span className="font-medium">Entrega:</span> {view.destination}
                </span>
              </p>
            ) : null}

            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Bike className="h-4 w-4 shrink-0" aria-hidden />
              {view.hasDriver
                ? "Motoboy definido para esta entrega."
                : "Aguardando um motoboy aceitar a entrega."}
            </p>

            {view.hasProofOfDelivery ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
                Comprovante de entrega registrado.
              </p>
            ) : null}

            {view.price !== null ? (
              <p className="text-sm">
                <span className="font-medium">Valor da entrega:</span>{" "}
                {formatBrl(view.price)}
              </p>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
}
