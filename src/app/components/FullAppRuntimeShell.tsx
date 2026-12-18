import { lazy, Suspense, useEffect } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { HelmetProvider } from "react-helmet-async";

import { ErrorBoundary } from "@/shared/components/errors/ErrorBoundary";
import SessionProfileRuntimeShell from "@/app/components/SessionProfileRuntimeShell";
import { SEO } from "@/shared/components/seo/SEO";
import { queryClient } from "@/shared/utils/queryClient";
import { AccessibilityProvider } from "@/shared/components/accessibility/AccessibilityProvider";
import { SkipToContent } from "@/shared/components/accessibility/SkipToContent";
import { AppMotionProvider } from "@/shared/components/motion/AppMotionProvider";
import { scheduleBrowserIdleWork } from "@/shared/utils/browserIdle";
import "@/styles/accessibility.css";

const GlobalOverlays = lazy(() =>
  import("@/app/components/GlobalOverlays").then((module) => ({
    default: module.GlobalOverlays,
  })),
);

const AuthHashRedirect = lazy(() =>
  import("@/core/auth/components/AuthHashRedirect").then((module) => ({
    default: module.AuthHashRedirect,
  })),
);

interface FullAppRuntimeShellProps {
  shouldCheckAuthRedirect: boolean;
}

/**
 * Runtime completo das rotas contextuais/autenticadas.
 *
 * Mantem React Query, Helmet, acessibilidade, overlays, sessao e perfis fora
 * do bundle critico da raiz publica `/`. Como este shell so entra pelo
 * RoutedAppRuntime (que ja e lazy), sessao/perfis nao precisam de um segundo
 * lazy boundary interno que criaria outro degrau no refresh roteado.
 */
export default function FullAppRuntimeShell({
  shouldCheckAuthRedirect,
}: FullAppRuntimeShellProps) {
  useEffect(() =>
    scheduleBrowserIdleWork(
      () => {
        void import("@/core/authorization/services/CapabilityPreviewService").then(
          ({ CapabilityPreviewService }) => CapabilityPreviewService.initialize(),
        );

        void import("@/integrations/maps").then(({ setupDefaultProviders }) => {
          setupDefaultProviders();
        });
      },
      { timeoutMs: 2200, fallbackDelayMs: 900 },
    ),
  []);

  return (
    <ErrorBoundary onReset={() => window.location.reload()}>
      <AppMotionProvider>
      <HelmetProvider>
        <SEO />
        <QueryClientProvider client={queryClient}>
          <AccessibilityProvider>
            <SkipToContent />

            <Suspense fallback={null}>
              {shouldCheckAuthRedirect ? <AuthHashRedirect /> : null}
              <GlobalOverlays />
            </Suspense>

            <SessionProfileRuntimeShell />
          </AccessibilityProvider>
        </QueryClientProvider>
      </HelmetProvider>
      </AppMotionProvider>
    </ErrorBoundary>
  );
}
