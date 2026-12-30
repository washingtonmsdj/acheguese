import { useState } from "react";
import { AlertTriangle, Ban } from "lucide-react";
import { AdminUserService } from "@/core/admin/services/AdminUserService";
import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { Label } from "@/shared/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/shared/components/ui/radio-group";
import { Textarea } from "@/shared/components/ui/textarea";
import { logger } from "@/shared/utils/logger";
import { toast } from "sonner";
import {
  canCloseSuspendUserDialog,
  canSubmitSuspendUser,
  DEFAULT_SUSPENSION_DURATION,
  resolveSuspensionDuration,
  SUSPENSION_DURATIONS,
} from "./suspendUserDialogState";

interface SuspendUserDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  userName: string;
  onSuccess: () => void;
}

export function SuspendUserDialog({
  open,
  onOpenChange,
  userId,
  userName,
  onSuccess,
}: SuspendUserDialogProps) {
  const [duration, setDuration] = useState<string>(DEFAULT_SUSPENSION_DURATION);
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);
  // O formulário é do alvo: trocar o usuário apaga motivo/duração do anterior
  // já no render, antes de qualquer clique poder suspender o novo alvo com
  // o motivo escrito para outro.
  const [formUserId, setFormUserId] = useState(userId);
  if (formUserId !== userId) {
    setFormUserId(userId);
    setReason("");
    setDuration(DEFAULT_SUSPENSION_DURATION);
  }

  const resetForm = () => {
    setReason("");
    setDuration(DEFAULT_SUSPENSION_DURATION);
  };

  // Esc/X/Cancelar não fecham em voo; fechar sem suspender descarta o rascunho.
  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      if (!canCloseSuspendUserDialog(loading)) return;
      resetForm();
    }
    onOpenChange(nextOpen);
  };

  const handleSuspend = async () => {
    if (!canSubmitSuspendUser({ loading, reason, duration })) {
      if (!reason.trim()) {
        toast.error("Por favor, informe o motivo da suspensão");
      }
      return;
    }
    const normalizedReason = reason.trim();
    const selectedDuration = resolveSuspensionDuration(duration);
    if (!selectedDuration) {
      toast.error("Selecione uma duração de suspensão válida");
      return;
    }

    setLoading(true);
    try {
      const suspendedUntil = new Date();
      suspendedUntil.setDate(suspendedUntil.getDate() + selectedDuration.days);

      await AdminUserService.suspendProfile(
        userId,
        normalizedReason,
        suspendedUntil,
      );

      logger.info("Usuário suspenso", {
        userId,
        duration: selectedDuration.label,
        reason: normalizedReason,
      });
      toast.success(`${userName} foi suspenso por ${selectedDuration.label}`);

      // Ack provado: só agora fecha (e o rascunho não sobrevive).
      onSuccess();
      resetForm();
      onOpenChange(false);
    } catch (error) {
      logger.error("Erro ao suspender usuário:", error);
      toast.error("Erro ao suspender usuário");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="border-border bg-popover text-popover-foreground">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Ban className="h-5 w-5 text-destructive" aria-hidden="true" />
            Suspender usuário
          </DialogTitle>
          <DialogDescription className="text-muted-foreground">
            Suspender <span className="font-semibold text-foreground">{userName}</span>{" "}
            temporariamente.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="space-y-3">
            <Label>Duração da suspensão</Label>
            <RadioGroup value={duration} onValueChange={setDuration} disabled={loading}>
              {SUSPENSION_DURATIONS.map((option) => (
                <div key={option.value} className="flex items-center space-x-2">
                  <RadioGroupItem value={option.value} id={`suspension-${option.value}`} />
                  <Label
                    htmlFor={`suspension-${option.value}`}
                    className="cursor-pointer"
                  >
                    {option.label}
                  </Label>
                </div>
              ))}
            </RadioGroup>
          </div>

          <div className="space-y-2">
            <Label htmlFor="suspension-reason">Motivo da suspensão *</Label>
            <Textarea
              id="suspension-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Descreva o motivo da suspensão..."
              disabled={loading}
              className="min-h-[100px] border-input bg-background text-foreground"
            />
          </div>

          <div className="flex gap-2 rounded-lg border border-warning/30 bg-warning/10 p-3">
            <AlertTriangle
              className="mt-0.5 h-5 w-5 shrink-0 text-warning"
              aria-hidden="true"
            />
            <div className="text-xs text-foreground/85">
              <p className="mb-1 font-semibold text-warning">Atenção</p>
              <p>
                O usuário não poderá acessar a plataforma durante o período de
                suspensão.
              </p>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => handleOpenChange(false)}
            disabled={loading}
          >
            Cancelar
          </Button>
          <Button
            variant="destructive"
            onClick={() => void handleSuspend()}
            disabled={!canSubmitSuspendUser({ loading, reason, duration })}
          >
            {loading ? "Suspendendo..." : "Suspender usuário"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
