import { lazy, Suspense, useLayoutEffect } from "react";
import { useLocation } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { QueryClientProvider } from "@tanstack/react-query";

import { AppRoutes } from "@/app/routes/AppRoutes";
import { ErrorBoundary } from "@/shared/components/errors/ErrorBoundary";
import { SkipToContent } from "@/shared/components/accessibility/SkipToContent";
import { PassivePageFallback } from "@/shared/components/loading/PassivePageFallback";
import {
  applyAccessibilityPreferences,
  readAccessibilityPreferences,
  subscribeAccessibilityPreferences,
} from "@/shared/accessibility/preferences";
import { queryClient } from "@/shared/utils/queryClient";
import { AppMotionProvider } from "@/shared/components/motion/AppMotionProvider";

const GlobalOverlays = lazy(() =>
  import("@/app/components/GlobalOverlays").then((module) => ({
    default: module.GlobalOverlays,
  })),
);

/**
 * Runtime enxuto das superficies publicas (home do Complexo, areas e
 * institucionais): nenhuma consome sessao/perfil/territorio contextual
 * nem o AccessibilityProvider. As preferencias persistidas (fonte
 * grande/alto contraste) ainda valem aqui: sao aplicadas na raiz pelo
 * modulo puro de preferencias, sem contexto; o menu entra lazy pelo GlobalOverlays, sobre o mesmo SSOT. React Query entra (singleton compartilhado)
 * porque o formulario do DPO usa useMutation; sem provider a pagina
 * caia no ErrorBoundary (onda 201). Carregar o runtime completo antes
 * do conteudo deixava a raiz em fallback vazio por dezenas de segundos
 * (onda 175). Overlays (cookies/offline) entram lazy, sem bloquear a pagina.
 * Navegar para fora do publico troca para o FullAppRuntimeShell.
 */
// Rotas publicas sem ancora propria de skip: a raiz/areas/restaurante do
// portal do Nordeste e o pre-lancamento declaram a sua (NordesteShell /
// PreLaunchLandingPage); montar o global nelas duplicaria o skip link.
const PUBLIC_ROUTES_WITHOUT_OWN_SKIP_LINK = new Set([
  "/como-funciona",
  "/sobre",
  "/contato",
  "/termos",
  "/privacidade",
  "/dpo",
  "/status",
]);

export default function PublicRuntimeShell() {
  const { pathname } = useLocation();
  // Layout effect (antes da pintura do shell) + sincronia entre abas:
  // o bootstrap pre-pintura ja aplicou as classes, aqui so reafirma e
  // acompanha mudanca feita em outra aba/runtime completo.
  useLayoutEffect(() => {
    const applyPersisted = () =>
      applyAccessibilityPreferences(
        document.documentElement,
        readAccessibilityPreferences(),
      );
    applyPersisted();
    return subscribeAccessibilityPreferences(applyPersisted);
  }, []);
  return (
    <ErrorBoundary onReset={() => window.location.reload()}>
      <AppMotionProvider>
      <HelmetProvider>
        <QueryClientProvider client={queryClient}>
        {PUBLIC_ROUTES_WITHOUT_OWN_SKIP_LINK.has(pathname) ? (
          <SkipToContent />
        ) : null}
        <Suspense fallback={<PassivePageFallback />}>
          <AppRoutes />
        </Suspense>
        <Suspense fallback={null}>
          <GlobalOverlays />
        </Suspense>
        </QueryClientProvider>
      </HelmetProvider>
      </AppMotionProvider>
    </ErrorBoundary>
  );
}
