import { useCallback, useEffect, useRef, useState } from "react";
import type { MobilityPriceQuote } from "@/core/pricing/services/MobilityPriceQuoteService";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { Button } from "@/shared/components/ui/button";
import { formatBrl } from "@/shared/utils/currency";
import {
  mobilityScopeProps,
  type MobilityScopeService,
} from "@/modules/mobility/components/identity";

export type ConfirmQuote = (quote: MobilityPriceQuote) => Promise<boolean>;

function formatDistance(meters: number): string {
  return meters < 1000
    ? `${meters} m`
    : `${(meters / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km`;
}

/**
 * Mostra a cotação do servidor e só segue se a pessoa aceitar. O valor vem
 * pronto: aqui não se calcula nem se altera preço. Cotação vencida não pode
 * ser confirmada; o servidor também recusa.
 */
export function useQuoteConfirmation(service: MobilityScopeService) {
  const [quote, setQuote] = useState<MobilityPriceQuote | null>(null);
  const [expired, setExpired] = useState(false);
  const resolverRef = useRef<((accepted: boolean) => void) | null>(null);

  const settle = useCallback((accepted: boolean) => {
    resolverRef.current?.(accepted);
    resolverRef.current = null;
    setQuote(null);
  }, []);

  const confirmQuote = useCallback<ConfirmQuote>((nextQuote) => {
    resolverRef.current?.(false);
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
      setExpired(false);
      setQuote(nextQuote);
    });
  }, []);

  useEffect(() => {
    if (!quote) return;
    const remaining = new Date(quote.expires_at).getTime() - Date.now();
    const timer = window.setTimeout(
      () => setExpired(true),
      Math.max(0, remaining),
    );
    return () => window.clearTimeout(timer);
  }, [quote]);

  // Sair da tela com a pergunta aberta equivale a não aceitar.
  useEffect(() => () => resolverRef.current?.(false), []);

  const isDelivery = service === "entrega";
  const dialog = (
    <Dialog open={quote !== null} onOpenChange={(open) => !open && settle(false)}>
      <DialogContent
        {...mobilityScopeProps(service, "max-w-sm rounded-2xl bg-card")}
      >
        {quote ? (
          <>
            <DialogHeader className="text-left">
              <DialogTitle className="text-base font-semibold">
                {isDelivery ? "Valor da entrega" : "Valor da corrida"}
              </DialogTitle>
              <p className="text-4xl font-bold tracking-tight text-foreground">
                {formatBrl(quote.amount)}
              </p>
              <DialogDescription>
                {expired
                  ? "Este valor venceu. Volte e peça um novo."
                  : `${formatDistance(quote.distance_meters)}, cerca de ${Math.max(1, Math.round(quote.duration_seconds / 60))} min de percurso. Você paga direto a quem ${isDelivery ? "entrega" : "dirige"}.`}
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-2">
              <Button
                type="button"
                className="h-12 rounded-xl text-base"
                disabled={expired}
                onClick={() => settle(true)}
              >
                {isDelivery ? "Pedir entrega" : "Pedir corrida"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="h-11 rounded-xl"
                onClick={() => settle(false)}
              >
                Voltar e mudar
              </Button>
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );

  return { confirmQuote, quoteDialog: dialog };
}
