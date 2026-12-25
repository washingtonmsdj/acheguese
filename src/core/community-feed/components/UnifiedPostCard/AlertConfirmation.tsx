import { memo } from "react";

import { PostModule, PostModuleButton } from "./PostModule";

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

/** Quantos vizinhos confirmaram o alerta e, se houver ação, o botão de confirmar. */
export const AlertConfirmation = memo<AlertConfirmationProps>(
  ({ confirmationsCount, hasUserConfirmed = false, onConfirm }) => {
    if (confirmationsCount <= 0 && !onConfirm) return null;

    const summary =
      confirmationsCount <= 0
        ? "Ninguém confirmou ainda"
        : confirmationsCount === 1
          ? "1 vizinho confirmou"
          : `${confirmationsCount} vizinhos confirmaram`;

    return (
      <PostModule
        subject="alerta"
        label={summary}
        regionLabel="Confirmação da comunidade"
      >
        {onConfirm ? (
          <PostModuleButton
            onClick={onConfirm}
            aria-pressed={hasUserConfirmed}
            className={
              hasUserConfirmed
                ? "border border-primary bg-card text-primary hover:bg-card"
                : undefined
            }
          >
            {hasUserConfirmed ? "Confirmado" : "Confirmar"}
          </PostModuleButton>
        ) : null}
      </PostModule>
    );
  },
);

AlertConfirmation.displayName = "AlertConfirmation";
