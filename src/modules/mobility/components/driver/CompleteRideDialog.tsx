import { useEffect, useRef, useState } from "react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { isClosedRideStatus } from "@/core/mobility/core/RideLifecycleStatus";
import { parseFareMoney } from "@/core/mobility/services/fareMoney";
import { Button } from "@/shared/components/ui/button";
import { CheckCircle2, Info } from "lucide-react";
import { formatBrl } from "@/shared/utils/currency";

interface RideLike {
  id: string;
  status: string;
  origin?: string | null;
  destination?: string | null;
  suggested_price?: number | null;
  final_price?: number | null;
  [key: string]: unknown;
}

interface CompleteRideDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ride: RideLike | null;
  /**
   * Resolve `true` somente com a conclusão provada pelo servidor.
   * `false`/rejeição mantém o diálogo aberto para nova tentativa —
   * fechar sem prova afirmaria sucesso que não aconteceu.
   */
  onComplete: (rideId: string) => Promise<boolean>;
  loading?: boolean;
}

export function CompleteRideDialog({
  open,
  onOpenChange,
  ride,
  onComplete,
  loading = false,
}: CompleteRideDialogProps) {
  const [submitting, setSubmitting] = useState(false);
  const [failed, setFailed] = useState(false);
  // `loading` do pai só vira true num render posterior; o ref barra o
  // segundo clique síncrono antes disso.
  const submittingRef = useRef(false);

  const rideId = ride?.id?.trim() || null;
  const closed = isClosedRideStatus(ride?.status);
  const busy = loading || submitting;

  useEffect(() => {
    setFailed(false);
  }, [rideId, open]);

  const handleComplete = async () => {
    if (!rideId || closed || submittingRef.current) return;

    submittingRef.current = true;
    setSubmitting(true);
    setFailed(false);
    try {
      const success = await onComplete(rideId);
      if (success === true) {
        onOpenChange(false);
      } else {
        setFailed(true);
      }
    } catch {
      setFailed(true);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  // Ausência de preço continua ausência: nunca R$ 0,00 fingido
  // (zero válido registrado continua zero).
  const agreedPrice =
    parseFareMoney(ride?.final_price) ?? parseFareMoney(ride?.suggested_price);
  const agreedPriceLabel =
    agreedPrice === null ? "Sem valor registrado" : formatBrl(agreedPrice);
  const origin = ride?.origin?.trim() || "Não informada";
  const destination = ride?.destination?.trim() || "Não informado";

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && submittingRef.current) return;
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-success" aria-hidden="true" />
            Finalizar corrida
          </DialogTitle>
          <DialogDescription>
            Confirme a conclusão da corrida. O valor é controlado pelo contrato de pricing do servidor.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
            <div className="flex items-start justify-between gap-4 text-sm">
              <span className="text-muted-foreground">Origem</span>
              <span className="text-right font-medium text-foreground">
                {origin}
              </span>
            </div>
            <div className="flex items-start justify-between gap-4 text-sm">
              <span className="text-muted-foreground">Destino</span>
              <span className="text-right font-medium text-foreground">
                {destination}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4 text-sm">
              <span className="text-muted-foreground">Valor registrado</span>
              <span className="font-bold text-success">{agreedPriceLabel}</span>
            </div>
          </div>

          {closed ? (
            <p role="status" className="text-sm text-muted-foreground">
              Esta corrida já está encerrada e não pode ser finalizada novamente.
            </p>
          ) : null}

          {failed ? (
            <p role="alert" className="text-sm text-destructive">
              Não foi possível finalizar a corrida. Ela continua aberta — tente novamente.
            </p>
          ) : null}

          <div className="flex gap-2 rounded-lg border border-info/25 bg-info/10 p-3 text-info">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p className="text-xs leading-relaxed">
              <strong>Contrato de pricing:</strong> o motorista não altera o valor ao finalizar a corrida. Ajustes comerciais passam pelo owner server-side apropriado.
            </p>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={busy}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={() => void handleComplete()}
            disabled={busy || !rideId || closed}
            aria-busy={busy}
          >
            {busy ? "Finalizando..." : "Finalizar corrida"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
