/**
 * DriverReviewDialog
 * 
 * Dialog para revisar cadastro de motorista
 */

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { Button } from "@/shared/components/ui/button";
import { Textarea } from "@/shared/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import { Car, CheckCircle, XCircle, Loader2 } from "lucide-react";
import type { DriverReviewDialogProps } from "../../sections/types";
import { DriverInfoCard } from "../cards";
import { resolveDriverLicenseExpiryState } from "@/core/mobility/utils/driverRegistration";

const LICENSE_BLOCK_REASON = {
  expired: "a CNH está vencida",
  missing: "a validade da CNH não foi informada",
  invalid: "a validade da CNH está ilegível",
} as const;

export function DriverReviewDialog({
  open,
  onOpenChange,
  driver,
  rejectionReason,
  onRejectionReasonChange,
  onApprove,
  onReject,
  processing,
}: DriverReviewDialogProps) {
  if (!driver) return null;

  // Fail-closed na moderação: os portões operacionais já recusam CNH
  // vencida/ausente/ilegível (SSOT resolveDriverLicenseExpiryState);
  // aprovar aqui só criaria um verificado incapaz de operar.
  const licenseState = resolveDriverLicenseExpiryState(driver.license_expiry);
  const canApprove = licenseState === "valid";

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && processing) return;
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Car className="h-5 w-5 text-teal-500" />
            Revisar Cadastro de Motorista
          </DialogTitle>
          <DialogDescription>
            Analise os dados e documentos do motorista antes de aprovar
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 mt-4">
          {/* Driver Info */}
          <DriverInfoCard driver={driver} />

          {/* Rejection Reason */}
          <div>
            <h4 className="text-sm font-semibold mb-2">
              Motivo da rejeição (se aplicável)
            </h4>
            <Textarea
              placeholder="Descreva o motivo da rejeição..."
              value={rejectionReason}
              disabled={processing}
              onChange={(e) => onRejectionReasonChange(e.target.value)}
              className="min-h-[80px]"
            />
          </div>

          {licenseState !== "valid" && (
            <p role="alert" className="text-sm font-medium text-destructive">
              Aprovação bloqueada: {LICENSE_BLOCK_REASON[licenseState]}.
              Rejeite informando o motivo ou aguarde a regularização do
              cadastro.
            </p>
          )}

          {/* Action Buttons */}
          <div className="flex gap-3 pt-2">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  onClick={onApprove}
                  disabled={processing || !canApprove}
                  className="flex-1 bg-green-600 hover:bg-green-700"
                >
                  {processing ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  ) : (
                    <CheckCircle className="h-4 w-4 mr-2" />
                  )}
                  Aprovar Motorista
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                <p>
                  {canApprove
                    ? "Aprovar cadastro e permitir que o motorista comece a aceitar corridas"
                    : "Aprovação bloqueada até a CNH estar válida"}
                </p>
              </TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  onClick={onReject}
                  disabled={processing}
                  variant="destructive"
                  className="flex-1"
                >
                  {processing ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  ) : (
                    <XCircle className="h-4 w-4 mr-2" />
                  )}
                  Rejeitar
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                <p>Rejeitar cadastro - motorista será notificado com o motivo informado</p>
              </TooltipContent>
            </Tooltip>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
