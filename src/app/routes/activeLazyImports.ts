/**
 * Lazy imports reachable from the active AppLayout runtime only.
 *
 * Post-MVP product modules deliberately do not belong here. Active horizontal
 * platform capabilities do, even when their current provider set is limited
 * to one product module.
 */
import { lazy } from "react";

export const EmpresasLandingPage = lazy(
  () => import("@/app/pages/EmpresasLandingPage"),
);
export const BuscaPage = lazy(() => import("@/app/pages/BuscaPage"));
export const BuscarPage = lazy(() => import("@/app/pages/BuscarPage"));
export const NearbyPage = lazy(() => import("@/app/pages/NearbyPage"));
export const NotFound = lazy(() => import("@/app/pages/NotFound"));
export const MessagingInboxPage = lazy(
  () => import("@/app/pages/MessagingInboxPage"),
);
export const NotificationsPage = lazy(
  () => import("@/app/pages/NotificationsPage"),
);
export const NotificationPreferencesPage = lazy(
  () => import("@/app/pages/NotificationPreferencesPage"),
);

export const StateLandingPage = lazy(() =>
  import("@/app/routes/territorial/ActiveTerritorialModulePages").then(
    (module) => ({
      default: module.ActiveStateLandingPage,
    }),
  ),
);
export const CountryLandingPage = lazy(() =>
  import("@/core/routing/components/CountryLandingPage").then((module) => ({
    default: module.CountryLandingPage,
  })),
);
export const BrasilShowcasePage = lazy(() =>
  import("@/core/routing/components/BrasilShowcasePage").then((module) => ({
    default: module.BrasilShowcasePage,
  })),
);

export const ContaPage = lazy(
  () => import("@/modules/profile/pages/ContaHubPage"),
);
export const ContaEditarPerfilPage = lazy(
  () => import("@/modules/profile/pages/ContaEditarPerfilPage"),
);
export const ContaSegurancaPage = lazy(
  () => import("@/modules/profile/pages/ContaSegurancaPage"),
);
export const ContaPreferenciasPage = lazy(
  () => import("@/modules/profile/pages/ContaPreferenciasPage"),
);
export const ContaEnderecosPage = lazy(
  () => import("@/modules/profile/pages/ContaEnderecosPage"),
);
export const ContaFavoritosPage = lazy(
  () => import("@/modules/profile/pages/ContaFavoritosPage"),
);

export const ProfileSettingsPage = lazy(
  () => import("@/app/pages/ProfileSettingsPage"),
);
export const ProfilePublicRoute = lazy(
  () => import("@/core/routing/components/ProfilePublicRoute"),
);

export const EmpresasCadastroLandingPage = lazy(
  () => import("@/modules/business/pages/EmpresasCadastroLandingPage"),
);
export const EmpresaDetailLandingPage = lazy(
  () => import("@/app/pages/EmpresaDetailLandingPage"),
);
export const BusinessRouteResolver = lazy(
  () => import("@/core/routing/components/BusinessRouteResolver"),
);

export const MapaPage = lazy(() => import("@/app/pages/MapaPage"));

export const TerritorialCategoryBusinessPage = lazy(() =>
  import("@/app/routes/territorial/ActiveTerritorialModulePages").then(
    (module) => ({
      default: module.TerritorialCategoryBusinessPage,
    }),
  ),
);
export const TerritorialMapPage = lazy(() =>
  import("@/app/routes/territorial/ActiveTerritorialModulePages").then(
    (module) => ({
      default: module.TerritorialMapPage,
    }),
  ),
);
export const TerritorialBusinessPortalPage = lazy(() =>
  import("@/app/routes/territorial/ActiveTerritorialModulePages").then(
    (module) => ({
      default: module.TerritorialBusinessPortalPage,
    }),
  ),
);
export const TerritorialNearbyPortalPage = lazy(() =>
  import("@/app/routes/territorial/ActiveTerritorialModulePages").then(
    (module) => ({
      default: module.TerritorialNearbyPortalPage,
    }),
  ),
);
export const TerritorialSearchPortalPage = lazy(() =>
  import("@/app/routes/territorial/ActiveTerritorialModulePages").then(
    (module) => ({
      default: module.TerritorialSearchPortalPage,
    }),
  ),
);

export const ActiveTerritorialLayout = lazy(() =>
  import("@/app/routes/territorial/ActiveTerritorialModulePages").then(
    (module) => ({
      default: module.ActiveTerritorialLayout,
    }),
  ),
);
export const ActiveTerritoryPortalLayout = lazy(() =>
  import("@/app/routes/territorial/ActiveTerritorialModulePages").then(
    (module) => ({
      default: module.ActiveTerritoryPortalLayout,
    }),
  ),
);

export const TermosPage = lazy(() => import("@/app/pages/TermosPage"));
export const PrivacidadePage = lazy(
  () => import("@/app/pages/PrivacidadePage"),
);
export const OfflineSettingsPage = lazy(
  () => import("@/app/pages/OfflineSettingsPage"),
);
export const PrivacySettingsPage = lazy(
  () => import("@/app/pages/PrivacySettingsPage"),
);
export const DPOContactPage = lazy(() => import("@/app/pages/DPOContactPage"));