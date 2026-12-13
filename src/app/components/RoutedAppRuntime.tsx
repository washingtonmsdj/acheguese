import { lazy, Suspense } from "react";
import { BrowserRouter, useLocation } from "react-router-dom";

import { hasAuthCallbackMarker } from "@/core/auth/utils/authCallback";
import { isPublicRuntimeRoute } from "@/core/routing/config/authRequiredRuntimeRoutes";
import { PassivePageFallback } from "@/shared/components/loading/PassivePageFallback";

const FullAppRuntimeShell = lazy(
  () => import("@/app/components/FullAppRuntimeShell"),
);
const PublicRuntimeShell = lazy(
  () => import("@/app/components/PublicRuntimeShell"),
);

function RoutedAppRuntimeContent() {
  const location = useLocation();
  const shouldCheckAuthRedirect = hasAuthCallbackMarker(
    location.search,
    location.hash,
  );

  // Publico nao espera sessao/perfil/territorio nem o grafo do runtime
  // completo (onda 175: raiz em fallback vazio). Callback de auth sempre
  // passa pelo runtime completo.
  if (!shouldCheckAuthRedirect && isPublicRuntimeRoute(location.pathname)) {
    return (
      <Suspense fallback={<PassivePageFallback />}>
        <PublicRuntimeShell />
      </Suspense>
    );
  }

  return (
    <Suspense fallback={<PassivePageFallback />}>
      <FullAppRuntimeShell shouldCheckAuthRedirect={shouldCheckAuthRedirect} />
    </Suspense>
  );
}

/**
 * Router unico: publico enxuto, restante no runtime completo.
 */
export default function RoutedAppRuntime() {
  return (
    <BrowserRouter>
      <RoutedAppRuntimeContent />
    </BrowserRouter>
  );
}
