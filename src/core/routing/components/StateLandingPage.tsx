/**
 * StateLandingPage - Landing pública para nível estadual
 *
 * Lista cidades ativas dentro do estado.
 * Serve como fallback elegante e base futura de escala.
 * Quando há apenas 1 cidade ativa, ainda mostra a landing (não redireciona).
 */

import { useEffect, useState, type ComponentType } from 'react';
import { useParams } from 'react-router-dom';
import { Building2 } from 'lucide-react';
import { getStateByCode } from '@/core/location/data/brazilianStates';
import { TERRITORY_CONFIG } from '@/core/routing/config/territory';
import { getStateData, getActiveCitiesByState } from '@/core/landing/services/LandingService';
import { SEO } from '@/shared/components/seo/SEO';
import { NoticeLoading, NoticePage } from '@/shared/components/states/NoticePage';
import { PlaceListPage } from './PlaceListPage';

interface CityItem {
  id: string;
  name: string;
  slug: string;
  geographic_path: string;
  metadata: Record<string, unknown>;
  district_count: number;
}

interface StateLandingPageProps {
  NotFoundComponent?: ComponentType;
}

export function StateLandingPage({ NotFoundComponent }: StateLandingPageProps = {}) {
  const params = useParams<{ state?: string; communitySlug?: string }>();
  const state = params.state ?? params.communitySlug;
  const country = TERRITORY_CONFIG.defaultCountry;

  const [stateData, setStateData] = useState<{ name: string; full_name: string } | null>(null);
  const [cities, setCities] = useState<CityItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  // Endereço que nem é sigla de estado: 404 na hora, sem consultar o banco.
  const isUnknownState = !state || !getStateByCode(state);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    if (!state || isUnknownState) return;

    async function load() {
      setIsLoading(true);

      try {
        const stateRow = await getStateData(country, state);

        if (!stateRow) {
          setNotFound(true);
          setIsLoading(false);
          return;
        }

        if (stateRow.metadata?.is_navigable === false || stateRow.status !== 'active') {
          setNotFound(true);
          setIsLoading(false);
          return;
        }

        setNotFound(false);
        setStateData({ name: stateRow.name, full_name: stateRow.full_name });

        const activeCities = await getActiveCitiesByState(stateRow.id);
        const mappedCities: CityItem[] = activeCities.map((cityItem) => ({
          id: cityItem.id,
          name: cityItem.name,
          slug: cityItem.slug,
          geographic_path: cityItem.geographic_path,
          metadata: cityItem.metadata || {},
          district_count: cityItem.district_count || 0,
        }));

        setCities(mappedCities);
      } catch {
        // Erro de leitura nao e "estado nao encontrado" nem lista vazia.
        setLoadError(true);
      } finally {
        setIsLoading(false);
      }
    }

    load();
  }, [state, country, isUnknownState]);

  if (isLoading && !isUnknownState) return <NoticeLoading label="Carregando cidades…" />;

  if (loadError) {
    return (
      <>
        <SEO title="Erro ao carregar" noIndex />
        <NoticePage
          alert
          title="Não foi possível carregar este estado"
          primary={{
            label: "Tentar novamente",
            onClick: () => window.location.reload(),
          }}
        >
          A leitura falhou. Tente de novo em instantes.
        </NoticePage>
      </>
    );
  }

  if (notFound || isUnknownState) {
    if (NotFoundComponent) return <NotFoundComponent />;

    return (
      <>
        <SEO title="Estado não encontrado" noIndex />
        <NoticePage
          title="Estado não encontrado"
          primary={{ label: "Voltar para o início", to: "/" }}
        >
          Ainda não chegamos aqui.
        </NoticePage>
      </>
    );
  }

  const stateCode = state?.toUpperCase() || "";
  const stateName = stateData?.full_name || stateData?.name || stateCode;

  return (
    <>
      <SEO
        title={stateName}
        description={`Descubra as cidades ativas em ${stateData?.name || stateCode} e explore empresas, serviços e a vida dos bairros.`}
        url={state ? `/${state}` : undefined}
      />
      <PlaceListPage
        title={stateName}
        lead={
          cities.length === 1
            ? "1 cidade no Achegue-se."
            : `${cities.length} cidades no Achegue-se.`
        }
        icon={Building2}
        emptyText="Ainda não há cidade no ar neste estado."
        note={`Outras cidades de ${stateData?.name || stateCode} entram aos poucos.`}
        items={cities.map((city) => ({
          id: city.id,
          name: city.name,
          detail:
            city.district_count > 0
              ? `${city.district_count} ${city.district_count === 1 ? "bairro" : "bairros"}`
              : "Cidade inteira",
          to: `/${state}/${city.slug}`,
        }))}
      />
    </>
  );
}
