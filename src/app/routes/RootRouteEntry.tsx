/**
 * RootRouteEntry
 *
 * Entrada pública do MVP: a raiz é o portal do Complexo do Nordeste
 * (`NordesteHomePage`), que linka para Empresas, Mapa, Perto de mim e Busca.
 * A superfície segue a divisão domínio/capability do MVP: Business/Empresas
 * como domínio ativo e Mapa, Perto de mim e Busca como capabilities
 * horizontais do território.
 * Não encaminha para domínios pausados. Em pré-lançamento, mostra a landing de espera.
 *
 * `TerritoryEntryPage` (entrada anterior) deixou de ser roteada; permanece no
 * repositório até decisão explícita de remoção.
 */
import { lazy, Suspense } from "react";
import { PRELAUNCH_LOCKDOWN_ENABLED } from "@/app/config/releaseMode";

const LazyPreLaunchLandingPage = lazy(() =>
  import("@/app/pages/PreLaunchLandingPage"),
);
const LazyNordesteHomePage = lazy(() => import("@/app/pages/NordesteHomePage"));

function EntryFallback() {
  return (
    <div
      className="min-h-screen bg-background"
      role="status"
      aria-label="Carregando entrada"
    />
  );
}

export default function RootRouteEntry() {
  const Entry = PRELAUNCH_LOCKDOWN_ENABLED
    ? LazyPreLaunchLandingPage
    : LazyNordesteHomePage;

  return (
    <Suspense fallback={<EntryFallback />}>
      <Entry />
    </Suspense>
  );
}
