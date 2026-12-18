/**
 * ConfirmationDialog
 *
 * Dialog de confirmação das ações de moderação de motorista
 * (suspender/reativar).
 *
 * Fail-closed (onda322b): `processing` é estado do pai e só vira `true`
 * num render posterior ao clique, então duplo clique/Enter repetido
 * disparava `onConfirm` duas vezes — duas suspensões e dois eventos de
 * moderação para o mesmo motorista. E fechar (Esc/X/Cancelar) durante o
 * processamento deixava a mutação órfã: ao concluir, o pai fechava o
 * dialog que estivesse aberto então, inclusive o de outro motorista.
 * Uma confirmação por abertura, sem fechar enquanto processa, e sem
 * confirmar ação sem título/descrição que digam o que será feito.
 */

import { useEffect, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { Button } from "@/shared/components/ui/button";
import { Loader2 } from "lucide-react";
import type { ConfirmationDialogProps } from "../../sections/types";

export function ConfirmationDialog({
  open,
  onOpenChange,
  title,
  description,
  onConfirm,
  variant = "default",
  processing,
}: ConfirmationDialogProps) {
  // Trava síncrona: vale já no segundo clique, antes de qualquer render.
  const confirmedRef = useRef(false);
  const [confirmed, setConfirmed] = useState(false);

  // Nova abertura = nova decisão; fechar rearma a confirmação.
  useEffect(() => {
    if (!open) {
      confirmedRef.current = false;
      setConfirmed(false);
    }
  }, [open]);

  const hasContext =
    typeof title === "string" &&
    title.trim().length > 0 &&
    typeof description === "string" &&
    description.trim().length > 0;
  const safeVariant = variant === "destructive" ? "destructive" : "default";
  const busy = processing === true;

  const handleOpenChange = (next: boolean) => {
    // Mutação em andamento não fica órfã: Esc/X/clique fora não fecham.
    if (!next && busy) return;
    onOpenChange(next);
  };

  const handleConfirm = () => {
    if (busy || confirmedRef.current || !hasContext) return;
    confirmedRef.current = true;
    setConfirmed(true);
    onConfirm();
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{hasContext ? title : "Confirmação indisponível"}</DialogTitle>
          <DialogDescription>
            {hasContext
              ? description
              : "Não foi possível identificar a ação a confirmar. Feche e tente novamente."}
          </DialogDescription>
        </DialogHeader>
        <div className="flex gap-3 pt-4">
          <Button
            variant="outline"
            className="flex-1"
            onClick={() => handleOpenChange(false)}
            disabled={busy}
          >
            Cancelar
          </Button>
          <Button
            variant={safeVariant}
            className="flex-1"
            onClick={handleConfirm}
            disabled={busy || confirmed || !hasContext}
          >
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                Processando...
              </>
            ) : (
              "Confirmar"
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
