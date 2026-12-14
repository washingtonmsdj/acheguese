/**
 * Redireciona URLs legadas `/home-nordeste/*` para a URL oficial do portal.
 * Arquivo próprio: `nordesteRoutes.tsx` exporta função de rotas, não
 * componente (react-refresh/only-export-components).
 */
import { Navigate, useLocation } from "react-router-dom";
import { toOfficialNordestePath } from "./nordesteLegacyPath";

export function LegacyNordesteRedirect() {
  const { pathname, search, hash } = useLocation();
  return <Navigate to={toOfficialNordestePath(pathname, search, hash)} replace />;
}
