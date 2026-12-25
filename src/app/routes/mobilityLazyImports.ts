import { lazy } from "react";

/**
 * Telas da Mobilidade. Declarar o carregador não monta nada: as rotas só
 * existem quando isMobilitySurfaceEnabled() é verdadeiro.
 */
export const MobilidadeLandingPage = lazy(
  () => import("@/modules/mobility/pages/MobilidadeLandingPage"),
);
export const PassageiroPage = lazy(
  () => import("@/modules/mobility/pages/PassageiroPage"),
);
export const BuscandoMotoristaPage = lazy(
  () => import("@/modules/mobility/pages/BuscandoMotoristaPage"),
);
export const HistoricoPage = lazy(
  () => import("@/modules/mobility/pages/HistoricoPage"),
);
export const EmergencyContactsPage = lazy(
  () => import("@/modules/mobility/pages/EmergencyContactsPage"),
);
export const TrackRidePage = lazy(
  () => import("@/modules/mobility/pages/TrackRidePage"),
);

// Lado de quem trabalha. As telas operacionais têm um dono só, em
// core/mobility: aqui só se declara o carregador.
const driverSurface = () => import("@/core/mobility/components/driver");

export const DriverServiceGuard = lazy(
  () => import("@/modules/mobility/components/driver/DriverServiceGuard"),
);
export const PainelCondutorPage = lazy(
  () => import("@/modules/mobility/pages/PainelCondutorPage"),
);
export const CadastroCondutorPage = lazy(
  () => import("@/modules/mobility/pages/CadastroCondutorPage"),
);
export const DriverAvailability = lazy(() =>
  driverSurface().then((m) => ({ default: m.DriverAvailabilityLayout })),
);
export const DriverRides = lazy(() =>
  driverSurface().then((m) => ({ default: m.DriverRidesLayout })),
);
export const DriverDeliveries = lazy(() =>
  driverSurface().then((m) => ({ default: m.DriverDeliveriesLayout })),
);
export const DriverEarnings = lazy(() =>
  driverSurface().then((m) => ({ default: m.DriverEarningsLayout })),
);
export const DriverSettings = lazy(() =>
  driverSurface().then((m) => ({ default: m.DriverSettingsLayout })),
);
