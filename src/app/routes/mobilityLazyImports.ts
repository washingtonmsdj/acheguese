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

export const DriverGuard = lazy(
  () => import("@/modules/central/guards/DriverGuard"),
);
export const CentralMotoristaPage = lazy(
  () => import("@/modules/central/pages/CentralMotoristaPage"),
);
export const CadastroCondutorPage = lazy(
  () => import("@/modules/mobility/pages/CadastroCondutorPage"),
);
export const CentralMotoristaDisponibilidadePage = lazy(
  () =>
    import("@/modules/central/pages/motorista/CentralMotoristaDisponibilidadePage"),
);
export const CentralMotoristaCorridasPage = lazy(
  () => import("@/modules/central/pages/motorista/CentralMotoristaCorridasPage"),
);
export const CentralMotoristaGanhosPage = lazy(
  () => import("@/modules/central/pages/motorista/CentralMotoristaGanhosPage"),
);
export const CentralMotoristaConfiguracoesPage = lazy(
  () =>
    import("@/modules/central/pages/motorista/CentralMotoristaConfiguracoesPage"),
);
export const CentralMotoboyPage = lazy(
  () => import("@/modules/central/pages/CentralMotoboyPage"),
);
export const CentralMotoboyDisponibilidadePage = lazy(
  () =>
    import("@/modules/central/pages/motoboy/CentralMotoboyDisponibilidadePage"),
);
export const CentralMotoboyEntregasPage = lazy(
  () => import("@/modules/central/pages/motoboy/CentralMotoboyEntregasPage"),
);
export const CentralMotoboyGanhosPage = lazy(
  () => import("@/modules/central/pages/motoboy/CentralMotoboyGanhosPage"),
);
export const CentralMotoboyConfiguracoesPage = lazy(
  () =>
    import("@/modules/central/pages/motoboy/CentralMotoboyConfiguracoesPage"),
);
