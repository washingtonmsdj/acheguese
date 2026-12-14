import { lazy, type ReactNode } from "react";
import { Route, Routes } from "react-router-dom";

import { AppLayoutSidebar } from "@/app/components/AppLayoutSidebar";
import { AuthBrandHeader } from "@/app/components/auth/AuthBrandHeader";
import { getActiveBusinessVerticalKeys } from "@/app/config/businessVerticalScope";
import {
  isPlatformCapabilityEnabled,
  isProductModuleEnabled,
} from "@/app/config/lifecycleRegistry";
import TerritoryHomePage from "@/app/pages/TerritoryHomePage";
import { messagingRoutes } from "@/core/messaging/routes/messagingRoutes";
import { notificationRoutes } from "@/core/notifications/routes/notificationRoutes";
import { ProtectedRoute } from "@/core/routing/components/ProtectedRoute";
import { isDevAuthBypassEnabled } from "@/core/session/dev/devAuthBypass";
import { ACCOUNT_PATHS } from "@/core/routing/config/account";
import { OFFLINE_SETTINGS_PATH } from "@/core/routing/config/platformSettings";
import {
  TERRITORIAL_ROUTE_PARAMS,
  TERRITORIAL_ROUTE_STATIC_SEGMENTS,
  buildScopedTerritorialRoutePath,
  buildTerritorialBareRoutePath,
  buildTerritorialModuleRoutePath,
  buildTerritorialRoutePath,
} from "@/core/routing/config/territorialRoutePatterns";
import {
  APP_MODULE_SLUGS,
  buildAppModulePath,
} from "@/shared/config/moduleSlugs";

import * as P from "../activeLazyImports";
import {
  APP_LAYOUT_TERRITORIAL_DOMAIN_ROUTES,
  renderAppLayoutRouteDescriptors,
} from "./AppLayoutRouteRegistry";

const TERRITORIAL_PARAMS = TERRITORIAL_ROUTE_PARAMS;
const TERRITORIAL_STATIC = TERRITORIAL_ROUTE_STATIC_SEGMENTS;

const protectedElement = (element: ReactNode) => (
  <ProtectedRoute>{element}</ProtectedRoute>
);

// DEV-ONLY (frente/dev-bypass-passageiro): the passenger subtree below is
// preserved code that the active MVP tree deliberately does not route
// (product module "mobility" is paused in the registry). It is wired here
// only while the dev auth bypass gate is on (DEV + VITE_DEV_BYPASS_AUTH=1
// in an unversioned .env.local); with the gate off, none of these routes
// exist and this tree is exactly the production one. The `/mobilidade`
// landing is NOT wired: it requires a resolved territory handed over by
// the territorial runtime, which is not part of the session/data seams
// this package gates — the passenger flow starts at `/mobilidade/passageiro`.
const DevPassageiroPage = lazy(
  () => import("@/modules/mobility/pages/PassageiroPage"),
);
const DevBuscandoMotoristaPage = lazy(
  () => import("@/modules/mobility/pages/BuscandoMotoristaPage"),
);
const DevHistoricoPage = lazy(
  () => import("@/modules/mobility/pages/HistoricoPage"),
);
const DevTrackRidePage = lazy(
  () => import("@/modules/mobility/pages/TrackRidePage"),
);

/**
 * Active MVP route tree.
 *
 * Paused product modules are absent from the rendered graph. Horizontal
 * platform capabilities are mounted from their own lifecycle and remain
 * independent from whichever product modules currently provide data/events.
 */
export function AppLayoutRoutes() {
  // DEV-ONLY bypass: passenger mobility subtree (see the lazy block above).
  const devBypass = isDevAuthBypassEnabled();
  const businessEnabled = isProductModuleEnabled("business");
  const activeBusinessVerticalKeys = businessEnabled
    ? getActiveBusinessVerticalKeys()
    : [];

  const profilesEnabled = isPlatformCapabilityEnabled("profiles");
  const accountEnabled = isPlatformCapabilityEnabled("account");
  const notificationsEnabled = isPlatformCapabilityEnabled("notifications");
  const messagingEnabled = isPlatformCapabilityEnabled("messaging");
  const territoryEnabled = isPlatformCapabilityEnabled("territory");
  const mapEnabled = isPlatformCapabilityEnabled("map");
  const nearbyEnabled = isPlatformCapabilityEnabled("nearby");
  const searchEnabled = isPlatformCapabilityEnabled("search");

  return (
    <Routes>
      <Route element={<AppLayoutSidebar />}>
        {profilesEnabled ? (
          <Route path="/u/:username" element={<P.ProfilePublicRoute />} />
        ) : null}

        {accountEnabled ? (
          <>
            <Route
              path={ACCOUNT_PATHS.preferences}
              element={protectedElement(<P.ContaPreferenciasPage />)}
            />
            <Route
              path={ACCOUNT_PATHS.privacy}
              element={protectedElement(<P.PrivacySettingsPage />)}
            />
            <Route
              path={ACCOUNT_PATHS.profileSettings}
              element={protectedElement(<P.ProfileSettingsPage />)}
            />
            <Route
              path={ACCOUNT_PATHS.security}
              element={protectedElement(<P.ContaSegurancaPage />)}
            />
            <Route
              path={ACCOUNT_PATHS.addresses}
              element={protectedElement(<P.ContaEnderecosPage />)}
            />
            {notificationsEnabled ? (
              <Route
                path={ACCOUNT_PATHS.notifications}
                element={protectedElement(<P.NotificationPreferencesPage />)}
              />
            ) : null}
            <Route
              path="/conta/editar/:profileId"
              element={protectedElement(<P.ContaEditarPerfilPage />)}
            />
            <Route
              path={ACCOUNT_PATHS.home}
              element={protectedElement(<P.ContaPage />)}
            />
          </>
        ) : null}

        {notificationsEnabled ? (
          <Route
            path={notificationRoutes.inbox()}
            element={protectedElement(<P.NotificationsPage />)}
          />
        ) : null}

        {messagingEnabled ? (
          <>
            <Route
              path={messagingRoutes.inbox()}
              element={protectedElement(<P.MessagingInboxPage />)}
            />
            <Route
              path={messagingRoutes.threadPattern()}
              element={protectedElement(<P.MessagingInboxPage />)}
            />
          </>
        ) : null}

        {businessEnabled ? (
          <>
            <Route
              path={buildAppModulePath(APP_MODULE_SLUGS.business)}
              element={<P.EmpresasLandingPage />}
            />
            <Route
              path={buildAppModulePath(APP_MODULE_SLUGS.business, "cadastrar")}
              element={protectedElement(
                <P.EmpresasCadastroLandingPage
                  header={<AuthBrandHeader showBack={false} />}
                  enabledVerticalKeys={activeBusinessVerticalKeys}
                />,
              )}
            />
          </>
        ) : null}

        {mapEnabled ? (
          <Route
            path={buildAppModulePath(APP_MODULE_SLUGS.map)}
            element={<P.MapaPage />}
          />
        ) : null}

        {nearbyEnabled ? (
          <Route
            path={buildAppModulePath(APP_MODULE_SLUGS.nearby)}
            element={<P.NearbyPage />}
          />
        ) : null}

        {searchEnabled ? (
          <>
            <Route
              path={buildAppModulePath(APP_MODULE_SLUGS.search)}
              element={<P.BuscaPage />}
            />
            <Route
              path={`/${TERRITORIAL_STATIC.searchAlias}`}
              element={<P.BuscarPage />}
            />
            <Route
              path={buildTerritorialModuleRoutePath(APP_MODULE_SLUGS.search)}
              element={<P.ActiveTerritorialLayout />}
            >
              <Route index element={<P.TerritorialSearchPortalPage />} />
            </Route>
            <Route
              path={buildTerritorialRoutePath(TERRITORIAL_STATIC.searchAlias)}
              element={<P.BuscarPage />}
            />
            <Route
              path={buildScopedTerritorialRoutePath(TERRITORIAL_STATIC.searchAlias)}
              element={<P.BuscarPage />}
            />
          </>
        ) : null}

        <Route path={OFFLINE_SETTINGS_PATH} element={<P.OfflineSettingsPage />} />

        {devBypass ? (
          <>
            <Route
              path="/mobilidade/passageiro"
              element={<DevPassageiroPage />}
            />
            <Route
              path="/mobilidade/passageiro/corridas"
              element={<DevPassageiroPage />}
            />
            <Route
              path="/mobilidade/buscando/:rideId"
              element={<DevBuscandoMotoristaPage />}
            />
            <Route
              path="/mobilidade/historico"
              element={<DevHistoricoPage />}
            />
            <Route path="/track/:token" element={<DevTrackRidePage />} />
          </>
        ) : null}

        {renderAppLayoutRouteDescriptors(APP_LAYOUT_TERRITORIAL_DOMAIN_ROUTES)}

        {territoryEnabled ? (
          <>
            <Route
              path={buildTerritorialBareRoutePath([TERRITORIAL_PARAMS.territorySlug])}
              element={<P.ActiveTerritoryPortalLayout />}
            >
              <Route
                path={TERRITORIAL_PARAMS.portalView}
                element={<TerritoryHomePage />}
              />
            </Route>
            <Route
              path={buildTerritorialBareRoutePath()}
              element={<P.ActiveTerritorialLayout />}
            >
              <Route index element={<TerritoryHomePage />} />
            </Route>
            <Route path="/:state" element={<P.StateLandingPage />} />
            <Route path="/brasil" element={<P.BrasilShowcasePage />} />
            <Route path="/br" element={<P.CountryLandingPage />} />
          </>
        ) : null}
      </Route>

      <Route path="*" element={<P.NotFound />} />
    </Routes>
  );
}
