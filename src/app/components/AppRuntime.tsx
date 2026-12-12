import { lazy, Suspense } from "react";

import { PassivePageFallback } from "@/shared/components/loading/PassivePageFallback";

const RoutedAppRuntime = lazy(() =>
  import("@/app/components/RoutedAppRuntime"),
);

/**
 * Runtime único: toda rota, inclusive `/`, roda dentro do Router.
 *
 * A antiga "raiz pública enxuta" montava a entrada sem Router para a landing
 * estática. O portal do Nordeste (`/`) usa Link/useNavigate, então ela foi removida.
 */
export function AppRuntime() {
  return (
    <Suspense fallback={<PassivePageFallback />}>
      <RoutedAppRuntime />
    </Suspense>
  );
}
