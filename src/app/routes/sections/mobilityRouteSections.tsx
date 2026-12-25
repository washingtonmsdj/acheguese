import type { ReactNode } from "react";
import { Outlet, Route } from "react-router-dom";

import { isMobilitySurfaceEnabled } from "@/app/config/mobilitySurfaceScope";
import { mobilityRoutes } from "@/core/mobility/routes/mobilityRoutes";
import { ProtectedRoute } from "@/core/routing/components/ProtectedRoute";
import {
  MobilityScope,
  type MobilityScopeService,
} from "@/modules/mobility/components/identity";

import * as M from "../mobilityLazyImports";

const protectedElement = (element: ReactNode) => (
  <ProtectedRoute>{element}</ProtectedRoute>
);

/** Lado de quem pede: entrada pública, pedido e acompanhamento. */
export function renderPublicMobilityRoutes(): ReactNode {
  if (!isMobilitySurfaceEnabled()) return null;

  return (
    <>
      <Route
        path={mobilityRoutes.public.home}
        element={<M.MobilidadeLandingPage />}
      />
      <Route
        path={mobilityRoutes.passageiro.home}
        element={protectedElement(<M.PassageiroPage />)}
      />
      <Route
        path={mobilityRoutes.passageiro.corridas}
        element={protectedElement(<M.HistoricoPage />)}
      />
      <Route
        path={mobilityRoutes.passageiro.buscandoPattern}
        element={protectedElement(<M.BuscandoMotoristaPage />)}
      />
      <Route
        path={mobilityRoutes.public.history}
        element={protectedElement(<M.HistoricoPage />)}
      />
      <Route
        path={mobilityRoutes.public.emergencyContacts}
        element={protectedElement(<M.EmergencyContactsPage />)}
      />
      {/* Link que o passageiro compartilha: quem abre não tem conta. */}
      <Route
        path={mobilityRoutes.public.trackPattern}
        element={<M.TrackRidePage />}
      />
    </>
  );
}

function PanelScope({ service }: { service: MobilityScopeService }) {
  return (
    <MobilityScope service={service}>
      <Outlet />
    </MobilityScope>
  );
}

/**
 * Lado de quem trabalha, dentro da Central (que já exige sessão). O cadastro
 * fica fora do DriverServiceGuard: quem ainda não é condutor precisa chegar nele.
 */
export function renderCentralMobilityRoutes(): ReactNode {
  if (!isMobilitySurfaceEnabled()) return null;

  return (
    <>
      <Route path="motorista" element={<PanelScope service="carro" />}>
        <Route path="cadastro" element={<M.CadastroCondutorPage service="motorista" />} />
        <Route element={<M.DriverServiceGuard service="motorista" />}>
          <Route index element={<M.PainelCondutorPage service="motorista" />} />
          <Route path="disponibilidade" element={<M.DriverAvailability service="motorista" />} />
          <Route path="corridas" element={<M.DriverRides />} />
          <Route path="ganhos" element={<M.DriverEarnings service="motorista" />} />
          <Route path="configuracoes" element={<M.DriverSettings service="motorista" />} />
        </Route>
      </Route>
      <Route path="motoboy" element={<PanelScope service="entrega" />}>
        <Route path="cadastro" element={<M.CadastroCondutorPage service="motoboy" />} />
        <Route element={<M.DriverServiceGuard service="motoboy" />}>
          <Route index element={<M.PainelCondutorPage service="motoboy" />} />
          <Route path="disponibilidade" element={<M.DriverAvailability service="motoboy" />} />
          <Route path="entregas" element={<M.DriverDeliveries />} />
          <Route path="ganhos" element={<M.DriverEarnings service="motoboy" />} />
          <Route path="configuracoes" element={<M.DriverSettings service="motoboy" />} />
        </Route>
      </Route>
    </>
  );
}
