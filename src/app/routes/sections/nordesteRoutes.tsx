/**
 * Rotas do portal do Complexo do Nordeste (superfície pública, sem AppLayoutSidebar).
 *
 * Owner único destas URLs (a base vem de `pages/nordeste/areas.ts`):
 *   /                    início  (resolvido por RootRouteEntry)
 *   /<área>              uma rota estática por área em AREAS
 *   /gastronomia/:slug   página de um estabelecimento
 *
 * As áreas são rotas estáticas, e não um `/:area` livre, para não capturar
 * `/ba`, `/brasil`, `/login` etc. da árvore territorial.
 *
 * `/home-nordeste/*` (fase de teste) redireciona para a URL oficial.
 */
import { lazy } from "react";
import { Navigate, Route, useLocation } from "react-router-dom";
import { AREAS, LEGACY_NORDESTE_BASE, NORDESTE_BASE } from "@/app/pages/nordeste/areas";
import { toOfficialNordestePath } from "./nordesteLegacyPath";

const NordesteAreaPage = lazy(() => import("@/app/pages/NordesteAreaPage"));
const NordesteRestaurantPage = lazy(() => import("@/app/pages/NordesteRestaurant"));

function LegacyNordesteRedirect() {
  const { pathname, search, hash } = useLocation();
  return <Navigate to={toOfficialNordestePath(pathname, search, hash)} replace />;
}

/** Chamada como função dentro de <Routes>: o React Router só aceita <Route> como filho. */
export function renderNordesteRoutes() {
  return [
    ...AREAS.map((area) => (
      <Route
        key={area.slug}
        path={`${NORDESTE_BASE}/${area.slug}`}
        element={<NordesteAreaPage area={area.slug} />}
      />
    )),
    <Route
      key="restaurante"
      path={`${NORDESTE_BASE}/gastronomia/:slug`}
      element={<NordesteRestaurantPage />}
    />,
    <Route key="legacy" path={LEGACY_NORDESTE_BASE} element={<LegacyNordesteRedirect />} />,
    <Route
      key="legacy-sub"
      path={`${LEGACY_NORDESTE_BASE}/*`}
      element={<LegacyNordesteRedirect />}
    />,
  ];
}
