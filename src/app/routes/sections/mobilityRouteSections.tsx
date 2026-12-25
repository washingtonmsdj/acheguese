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
 * fica fora do DriverGuard: quem ainda não é condutor precisa chegar nele.
 */
export function renderCentralMobilityRoutes(): ReactNode {
  if (!isMobilitySurfaceEnabled()) return null;

  return (
    <>
      <Route path="motorista" element={<PanelScope service="carro" />}>
        <Route path="cadastro" element={<M.CadastroCondutorPage service="motorista" />} />
        <Route element={<M.DriverGuard service="motorista" />}>
          <Route index element={<M.CentralMotoristaPage />} />
          <Route
            path="disponibilidade"
            element={<M.CentralMotoristaDisponibilidadePage />}
          />
          <Route path="corridas" element={<M.CentralMotoristaCorridasPage />} />
          <Route path="ganhos" element={<M.CentralMotoristaGanhosPage />} />
          <Route
            path="configuracoes"
            element={<M.CentralMotoristaConfiguracoesPage />}
          />
        </Route>
      </Route>
      <Route path="motoboy" element={<PanelScope service="entrega" />}>
        <Route path="cadastro" element={<M.CadastroCondutorPage service="motoboy" />} />
        <Route element={<M.DriverGuard service="motoboy" />}>
          <Route index element={<M.CentralMotoboyPage />} />
          <Route
            path="disponibilidade"
            element={<M.CentralMotoboyDisponibilidadePage />}
          />
          <Route path="entregas" element={<M.CentralMotoboyEntregasPage />} />
          <Route path="ganhos" element={<M.CentralMotoboyGanhosPage />} />
          <Route
            path="configuracoes"
            element={<M.CentralMotoboyConfiguracoesPage />}
          />
        </Route>
      </Route>
    </>
  );
}
