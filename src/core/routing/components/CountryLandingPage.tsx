/**
 * CountryLandingPage - Landing pública para nível país
 *
 * Lista estados ativos. Quando há apenas 1 estado ativo,
 * mostra a landing normalmente (não redireciona).
 * Base futura de escala nacional.
 */

import { useEffect, useState } from 'react';
import { Map } from 'lucide-react';
import { TERRITORY_CONFIG } from '@/core/routing/config/territory';
import { getCountryData, getActiveStates } from '@/core/landing/services/LandingService';
import { SEO } from '@/shared/components/seo/SEO';
import { NoticeLoading, NoticePage } from '@/shared/components/states/NoticePage';
import { PlaceListPage } from './PlaceListPage';

interface StateItem {
  id: string;
  name: string;
  full_name: string;
  slug: string;
  metadata: Record<string, unknown>;
  city_count: number;
}

export function CountryLandingPage() {
  const country = TERRITORY_CONFIG.defaultCountry;

  const [countryData, setCountryData] = useState<{ name: string } | null>(null);
  const [states, setStates] = useState<StateItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    async function load() {
      setIsLoading(true);

      try {
        const [countryRow, activeStates] = await Promise.all([
          getCountryData(country),
          getActiveStates(country),
        ]);

        setCountryData(countryRow ? { name: countryRow.name } : null);
        setStates(
          activeStates.map((state) => ({
            id: state.id,
            name: state.name,
            full_name: state.full_name || state.name,
            slug: state.slug,
            metadata: state.metadata || {},
            city_count: state.city_count || 0,
          })),
        );
      } catch {
        // Erro de leitura nao e pais sem estados: nao renderizar vazio.
        setLoadError(true);
      } finally {
        setIsLoading(false);
      }
    }

    load();
  }, [country]);

  const seo = {
    description:
      "Estados e cidades ativas no Achegue-se. Descubra empresas, serviços e a comunidade do seu bairro.",
    url: "/br",
  };

  if (isLoading) {
    return (
      <>
        <SEO title="Brasil" {...seo} />
        <NoticeLoading label="Carregando estados…" />
      </>
    );
  }

  if (loadError) {
    return (
      <>
        <SEO title="Brasil" {...seo} />
        <NoticePage
          alert
          title="Não foi possível carregar os estados"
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

  return (
    <>
      <SEO title={countryData?.name || "Brasil"} {...seo} />
      <PlaceListPage
        title={countryData?.name || "Brasil"}
        lead={
          states.length === 1
            ? "1 estado no Achegue-se."
            : `${states.length} estados no Achegue-se.`
        }
        icon={Map}
        emptyText="Ainda não há estado no ar."
        note="O Achegue-se cresce bairro a bairro. Outros estados entram aos poucos."
        items={states.map((item) => ({
          id: item.id,
          name: item.full_name,
          detail:
            item.city_count > 0
              ? `${item.city_count} ${item.city_count === 1 ? "cidade" : "cidades"}`
              : "Em breve",
          to: `/${item.slug}`,
        }))}
      />
    </>
  );
}
