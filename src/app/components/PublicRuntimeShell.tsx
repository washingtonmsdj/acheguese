import { lazy, Suspense } from "react";
import { HelmetProvider } from "react-helmet-async";
import { QueryClientProvider } from "@tanstack/react-query";

import { AppRoutes } from "@/app/routes/AppRoutes";
import { ErrorBoundary } from "@/shared/components/errors/ErrorBoundary";
import { PassivePageFallback } from "@/shared/components/loading/PassivePageFallback";
import { queryClient } from "@/shared/utils/queryClient";

const GlobalOverlays = lazy(() =>
  import("@/app/components/GlobalOverlays").then((module) => ({
    default: module.GlobalOverlays,
  })),
);

/**
 * Runtime enxuto das superficies publicas (home do Complexo, areas e
 * institucionais): nenhuma consome sessao/perfil/territorio contextual
 * ou acessibilidade global. React Query entra (singleton compartilhado)
 * porque o formulario do DPO usa useMutation; sem provider a pagina
 * caia no ErrorBoundary (onda 201). Carregar o runtime completo antes
 * do conteudo deixava a raiz em fallback vazio por dezenas de segundos
 * (onda 175). Overlays (cookies/offline) entram lazy, sem bloquear a pagina.
 * Navegar para fora do publico troca para o FullAppRuntimeShell.
 */
export default function PublicRuntimeShell() {
  return (
    <ErrorBoundary onReset={() => window.location.reload()}>
      <HelmetProvider>
        <QueryClientProvider client={queryClient}>
        <Suspense fallback={<PassivePageFallback />}>
          <AppRoutes />
        </Suspense>
        <Suspense fallback={null}>
          <GlobalOverlays />
        </Suspense>
        </QueryClientProvider>
      </HelmetProvider>
    </ErrorBoundary>
  );
}
