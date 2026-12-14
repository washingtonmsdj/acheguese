import { lazy } from "react";
import { Link, Route, Routes } from "react-router-dom";

import { isDevAuthBypassEnabled } from "@/core/session/dev/devAuthBypass";

import { BrandMark } from "@/app/components/navigation/PublicBrandHeader";
import { getActiveBusinessManagementNavigation } from "@/app/config/businessManagementSurfaceScope";
import { getActiveBusinessVerticalKeys } from "@/app/config/businessVerticalScope";
import { isProductModuleEnabled } from "@/app/config/lifecycleRegistry";
import { getActiveMessagingProviderIds } from "@/app/config/messagingProviderScope";
import { getActiveTerritoryNavigationModeIds } from "@/app/config/territoryNavigationScope";

import * as P from "../activeCentralLazyImports";

// DEV-ONLY (frente/dev-bypass + dev-bypass-motoboy): the driver and motoboy
// subtrees below are preserved code that the active MVP tree deliberately
// does not route. They are wired here only while the dev auth bypass gate
// is on (DEV + VITE_DEV_BYPASS_AUTH=1 in an unversioned .env.local); with
// the gate off, none of these routes exist and this tree is exactly the
// production one.
const DevDriverGuard = lazy(
  () => import("@/modules/central/guards/DriverGuard"),
);
const DevCentralMotoristaPage = lazy(
  () => import("@/modules/central/pages/CentralMotoristaPage"),
);
const DevCentralMotoristaCadastroPage = lazy(
  () => import("@/modules/central/pages/motorista/CentralMotoristaCadastroPage"),
);
const DevCentralMotoristaDisponibilidadePage = lazy(
  () =>
    import("@/modules/central/pages/motorista/CentralMotoristaDisponibilidadePage"),
);
const DevCentralMotoristaCorridasPage = lazy(
  () => import("@/modules/central/pages/motorista/CentralMotoristaCorridasPage"),
);
const DevCentralMotoristaGanhosPage = lazy(
  () => import("@/modules/central/pages/motorista/CentralMotoristaGanhosPage"),
);
const DevCentralMotoristaConfiguracoesPage = lazy(
  () =>
    import("@/modules/central/pages/motorista/CentralMotoristaConfiguracoesPage"),
);
const DevCentralMotoboyPage = lazy(
  () => import("@/modules/central/pages/CentralMotoboyPage"),
);
const DevCentralMotoboyCadastroPage = lazy(
  () => import("@/modules/central/pages/motoboy/CentralMotoboyCadastroPage"),
);
const DevCentralMotoboyDisponibilidadePage = lazy(
  () =>
    import("@/modules/central/pages/motoboy/CentralMotoboyDisponibilidadePage"),
);
const DevCentralMotoboyEntregasPage = lazy(
  () => import("@/modules/central/pages/motoboy/CentralMotoboyEntregasPage"),
);
const DevCentralMotoboyGanhosPage = lazy(
  () => import("@/modules/central/pages/motoboy/CentralMotoboyGanhosPage"),
);
const DevCentralMotoboyConfiguracoesPage = lazy(
  () =>
    import("@/modules/central/pages/motoboy/CentralMotoboyConfiguracoesPage"),
);

/**
 * Active MVP Central route tree.
 *
 * Only Business/Empresas management and Central infrastructure belong here.
 * Post-MVP modules remain preserved outside this graph until their lifecycle
 * is explicitly reactivated and certified.
 */
export function CentralRoutes() {
  const devBypass = isDevAuthBypassEnabled();
  const businessEnabled = isProductModuleEnabled("business");
  const billingEnabled = isProductModuleEnabled("billing");
  const mobilityEnabled = isProductModuleEnabled("mobility");
  const activeBusinessVerticalKeys = getActiveBusinessVerticalKeys();
  const navigationModeIds = getActiveTerritoryNavigationModeIds();
  const businessMessagingAvailable =
    getActiveMessagingProviderIds().includes("business");

  return (
    <Routes>
      <Route
        element={
          <P.CentralLayout
            businessEnabled={businessEnabled}
            billingEnabled={billingEnabled}
            navigationModeIds={navigationModeIds}
            brand={
              <Link
                to="/"
                className="inline-flex items-center gap-2 font-heading text-base font-bold tracking-tight text-foreground sm:text-xl"
                aria-label="Achegue-se, início"
              >
                <BrandMark />
                <span>achegue-se</span>
              </Link>
            }
          />
        }
      >
        <Route element={<P.CentralAccessGuard />}>
          <Route
            index
            element={<P.CentralHubPage businessEnabled={businessEnabled} />}
          />

          {businessEnabled ? (
            <>
              <Route
                path="empresas"
                element={
                  <P.CentralEmpresasPage billingEnabled={billingEnabled} />
                }
              />
              <Route
                path="empresas/nova"
                element={
                  <P.CriarEmpresaPage
                    enabledVerticalKeys={activeBusinessVerticalKeys}
                  />
                }
              />

              <Route
                path="empresas/:businessId"
                element={<P.BusinessAdminGuard />}
              >
                <Route
                  element={
                    <P.BusinessDashboardShellPage
                      navigationItems={getActiveBusinessManagementNavigation()}
                    />
                  }
                >
                  <Route
                    index
                    element={
                      <P.BusinessOverviewPage
                        messagingAvailable={businessMessagingAvailable}
                      />
                    }
                  />
                  <Route path="editar" element={<P.EditarEmpresaPage />} />
                  <Route path="fotos" element={<P.BusinessPhotosPage />} />
                  <Route
                    path="horarios"
                    element={<P.BusinessOpeningHoursPage />}
                  />
                  <Route
                    path="localizacao"
                    element={<P.BusinessLocationPage />}
                  />
                  <Route
                    path="produtos-servicos"
                    element={<P.BusinessCatalogPage />}
                  />
                  <Route path="dados" element={<P.BusinessDetailsPage />} />
                  <Route
                    path="configuracoes"
                    element={<P.BusinessSettingsPage />}
                  />
                  {mobilityEnabled ? (
                    <Route
                      path="pedidos"
                      element={<P.BusinessOrdersScreen />}
                    />
                  ) : null}
                </Route>
              </Route>
            </>
          ) : null}

          {devBypass ? (
            <Route element={<DevDriverGuard service="motorista" />}>
              <Route path="motorista" element={<DevCentralMotoristaPage />} />
              <Route
                path="motorista/cadastro"
                element={<DevCentralMotoristaCadastroPage />}
              />
              <Route
                path="motorista/disponibilidade"
                element={<DevCentralMotoristaDisponibilidadePage />}
              />
              <Route
                path="motorista/corridas"
                element={<DevCentralMotoristaCorridasPage />}
              />
              <Route
                path="motorista/ganhos"
                element={<DevCentralMotoristaGanhosPage />}
              />
              <Route
                path="motorista/configuracoes"
                element={<DevCentralMotoristaConfiguracoesPage />}
              />
            </Route>
          ) : null}

          {devBypass ? (
            <Route element={<DevDriverGuard service="motoboy" />}>
              <Route path="motoboy" element={<DevCentralMotoboyPage />} />
              <Route
                path="motoboy/cadastro"
                element={<DevCentralMotoboyCadastroPage />}
              />
              <Route
                path="motoboy/disponibilidade"
                element={<DevCentralMotoboyDisponibilidadePage />}
              />
              <Route
                path="motoboy/entregas"
                element={<DevCentralMotoboyEntregasPage />}
              />
              <Route
                path="motoboy/ganhos"
                element={<DevCentralMotoboyGanhosPage />}
              />
              <Route
                path="motoboy/configuracoes"
                element={<DevCentralMotoboyConfiguracoesPage />}
              />
            </Route>
          ) : null}

          <Route path="*" element={<P.NotFound />} />
        </Route>
      </Route>
    </Routes>
  );
}
