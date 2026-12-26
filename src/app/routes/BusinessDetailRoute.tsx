import { useParams } from "react-router-dom";

import EmpresaDetailLandingPage from "@/app/pages/EmpresaDetailLandingPage";
import BusinessRouteResolver from "@/core/routing/components/BusinessRouteResolver";
import { usePublicBusinessSnapshot } from "@/modules/business/public/hooks";

/**
 * Rota da página de uma empresa. A leitura dos dados começa junto com a
 * conferência do endereço, em vez de uma esperar a outra: a página usa a mesma
 * chave de cache e já encontra a resposta a caminho.
 */
export default function BusinessDetailRoute() {
  const { state, city, territorySlug, slug } = useParams<{
    state: string;
    city: string;
    territorySlug: string;
    slug: string;
  }>();
  usePublicBusinessSnapshot({ state, city, territorySlug, slug });

  return (
    <BusinessRouteResolver BusinessDetailComponent={EmpresaDetailLandingPage} />
  );
}
