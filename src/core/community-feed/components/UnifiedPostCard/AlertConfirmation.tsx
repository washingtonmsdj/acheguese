import React from "react";
import { memo } from "react";
import { Button } from "@/shared/components/ui/button";
import { Users, CheckCircle2 } from "lucide-react";
interface AlertConfirmationProps {
  confirmationsCount: number;
  hasUserConfirmed?: boolean;
  /**
   * Handler real de confirmação. Sem ele, nenhum botão é exibido:
   * não existe mutação de confirmação/contestação de post de alerta,
   * então a UI só mostra a contagem persistida, sem clique morto.
   */
  onConfirm?: () => void;
}

/**
 * Seção de confirmação para posts do tipo alerta.
 * Exibe a contagem persistida de confirmações e, apenas quando o
 * consumidor fornece um handler real, o botão de confirmar.
 *
 * @component
 */
export const AlertConfirmation = memo<AlertConfirmationProps>(
  ({ confirmationsCount, hasUserConfirmed, onConfirm }) => {
    return (
      <div
        className="w-full mb-4 p-3 bg-gray-800/30 rounded-lg"
        role="region"
        aria-label="Confirmação da comunidade"
      >
        <div className="flex items-center gap-2 mb-2">
          <Users className="w-4 h-4 text-gray-400" aria-hidden="true" />
          <span className="text-xs text-gray-400">
            Confirmação da comunidade
          </span>
        </div>
        {onConfirm ? (
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                onConfirm();
              }}
              className={`flex-1 h-8 text-xs ${
                hasUserConfirmed
                  ? "bg-green-500/20 text-green-400 border-green-500/30"
                  : "border-gray-600 text-gray-400 hover:bg-green-500/10"
              }`}
              aria-label={`Confirmar alerta. ${confirmationsCount} confirmações`}
              aria-pressed={hasUserConfirmed}
            >
              <CheckCircle2 className="w-3 h-3 mr-1" aria-hidden="true" />
              Confirmar ({confirmationsCount})
            </Button>
          </div>
        ) : (
          <span className="text-xs text-gray-400">
            {confirmationsCount}{" "}
            {confirmationsCount === 1 ? "confirmação" : "confirmações"}
          </span>
        )}
      </div>
    );
  },
);

AlertConfirmation.displayName = "AlertConfirmation";
