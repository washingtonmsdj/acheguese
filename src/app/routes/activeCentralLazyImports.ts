import { lazy } from "react";

/**
 * Lazy imports reachable from the active Central runtime only.
 *
 * Post-MVP domains remain versioned in their bounded contexts, but they must
 * not enter the MVP Central route graph while their lifecycle is paused.
 * Reativação exige conexão explícita a este boundary ativo.
 */
export const CentralLayout = lazy(() =>
  import("@/modules/central/components/CentralLayout").then((module) => ({
    default: module.CentralLayout,
  })),
);
export const CentralAccessGuard = lazy(() =>
  import("@/modules/central/guards/CentralAccessGuard").then((module) => ({
    default: module.CentralAccessGuard,
  })),
);
export const BusinessAdminGuard = lazy(() =>
  import("@/modules/central/guards/BusinessAdminGuard").then((module) => ({
    default: module.BusinessAdminGuard,
  })),
);

export const CentralHubPage = lazy(() =>
  import("@/modules/central/pages/CentralHubPage"),
);
export const CentralEmpresasPage = lazy(() =>
  import("@/modules/central/pages/CentralEmpresasPage"),
);
export const CriarEmpresaPage = lazy(() =>
  import("@/modules/business/pages/CriarEmpresaPage"),
);
export const EditarEmpresaPage = lazy(() =>
  import("@/modules/business/pages/EditarEmpresaPage"),
);
export const BusinessDashboardShellPage = lazy(() =>
  import("@/modules/business/dashboard/pages/BusinessDashboardShellPage"),
);
export const BusinessOverviewPage = lazy(() =>
  import("@/modules/business/dashboard/pages/BusinessOverviewPage"),
);
export const BusinessPhotosPage = lazy(() =>
  import("@/modules/business/dashboard/pages/BusinessPhotosPage"),
);
export const BusinessLocationPage = lazy(() => import("@/modules/business/dashboard/pages/BusinessLocationPage"));
export const BusinessCatalogPage = lazy(() => import("@/modules/business/dashboard/pages/BusinessCatalogPage"));
export const BusinessOpeningHoursPage = lazy(() =>
  import("@/modules/business/dashboard/pages/BusinessOpeningHoursPage"),
);
export const BusinessDetailsPage = lazy(() =>
  import("@/modules/business/dashboard/pages/BusinessDetailsPage"),
);
export const BusinessSettingsPage = lazy(() =>
  import("@/modules/business/dashboard/pages/BusinessSettingsPage"),
);
// Mobility surface: only rendered when the mobility module is active
// (route gate in CentralRoutes); the lazy loader alone mounts nothing.
export const BusinessOrdersScreen = lazy(() =>
  import("@/modules/mobility/pages/BusinessOrdersScreen"),
);

export const NotFound = lazy(() => import("@/app/pages/NotFound"));
