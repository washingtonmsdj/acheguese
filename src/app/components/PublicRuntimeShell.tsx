import { lazy, Suspense } from "react";
import { HelmetProvider } from "react-helmet-async";

import { AppRoutes } from "@/app/routes/AppRoutes";
import { ErrorBoundary } from "@/shared/components/errors/ErrorBoundary";
import { PassivePageFallback } from "@/shared/components/loading/PassivePageFallback";

const GlobalOverlays = lazy(() =>
  import("@/app/components/GlobalOverlays").then((module) => ({
    default: module.GlobalOverlays,
  })),
);

/**
 * Runtime enxuto das superficies publicas (home do Complexo, areas e
 * institucionais): nenhuma consome sessao/perfil/territorio contextual,
 * React Query ou acessibilidade global. Carregar o runtime completo antes
 * do conteudo deixava a raiz em fallback vazio por dezenas de segundos
 * (onda 175). Overlays (cookies/offline) entram lazy, sem bloquear a pagina.
 * Navegar para fora do publico troca para o FullAppRuntimeShell.
 */
export default function PublicRuntimeShell() {
  return (
    <ErrorBoundary onReset={() => window.location.reload()}>
      <HelmetProvider>
        <Suspense fallback={<PassivePageFallback />}>
          <AppRoutes />
        </Suspense>
        <Suspense fallback={null}>
          <GlobalOverlays />
        </Suspense>
      </HelmetProvider>
    </ErrorBoundary>
  );
}
