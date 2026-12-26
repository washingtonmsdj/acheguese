import type { ReactNode } from "react";

import { openAccessibilityMenu } from "@/shared/accessibility/accessibilityMenuBus";

/**
 * Entrada para o painel de acessibilidade dentro do cabeçalho, menu ou rodapé.
 * Onde ela existe, o botão flutuante sai da tela (accessibility-core.css) e
 * nada cobre o conteúdo. Funciona para visitante: não exige conta.
 */
export function AccessibilityTrigger({
  className,
  children = "Acessibilidade",
  label,
}: {
  className?: string;
  children?: ReactNode;
  /** Nome acessível quando o conteúdo é só um ícone. */
  label?: string;
}) {
  return (
    <button
      type="button"
      data-accessibility-entry
      className={className}
      aria-haspopup="dialog"
      aria-label={label}
      title={label}
      onClick={(event) => openAccessibilityMenu(event.currentTarget)}
    >
      {children}
    </button>
  );
}
