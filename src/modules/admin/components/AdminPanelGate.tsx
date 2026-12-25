import type { ReactNode } from "react";

import {
  isAdminPanelEnabled,
  type AdminPanelKey,
} from "@/shared/config/adminSurfaceScope";

/**
 * Gate único de painel admin embutido em superfície agregadora viva.
 * O escopo deriva do registry SSOT (ADMIN_PANEL_SCOPE → lifecycle): painel
 * de módulo pausado não monta — sem fetch, sem switch/botão desabilitado
 * visível, sem mutação. Não é fronteira de segurança (autoridade continua
 * server-side); é coerência de lifecycle.
 */
export function AdminPanelGate({
  panel,
  children,
}: {
  panel: AdminPanelKey;
  children: ReactNode;
}) {
  if (!isAdminPanelEnabled(panel)) {
    return null;
  }
  return <>{children}</>;
}
