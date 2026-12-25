/**
 * BusinessCanonicalRoute — rota territorial canônica de empresa.
 *
 * O resolver de BusinessUrlService é a fonte única da identidade territorial:
 * resultado nulo confirmado representa 404; falha de leitura representa erro.
 */
import { useEffect } from "react";
import type { ComponentType } from "react";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import { logger } from "@/shared/utils/logger";
import { BusinessUrlService } from "@/core/business/services/BusinessUrlService";
import { buildBusinessPublicUrlFromSegments } from "@/core/business/utils/businessPublicUrls";
import {
  NoticeLoading,
  NoticePage,
} from "@/shared/components/states/NoticePage";
import { logPageNotFound } from "@/core/public-identity/utils/identity-logger";

interface BusinessCanonicalRouteProps {
  BusinessDetailComponent?: ComponentType<{ businessId?: string }>;
}

export default function BusinessCanonicalRoute({
  BusinessDetailComponent,
}: BusinessCanonicalRouteProps = {}) {
  const { state, city, territorySlug, slug } = useParams<{
    state: string;
    city: string;
    territorySlug: string;
    slug: string;
  }>();

  const hasCanonicalSegments = Boolean(state && city && territorySlug && slug);
  const lookup = useQuery({
    queryKey: ["business", "canonical-route", state, city, territorySlug, slug],
    enabled: hasCanonicalSegments,
    queryFn: () => {
      if (!state || !city || !territorySlug || !slug) {
        throw new Error("Missing canonical business route segments");
      }
      return BusinessUrlService.resolveByTerritoryAndSlug(state, city, territorySlug, slug);
    },
  });

  // Só registrar 404 quando o owner concluiu a consulta sem uma empresa.
  // Falhas e tentativas de revalidação não são ausência de identidade.
  useEffect(() => {
    if (!state || !city || !territorySlug || !slug || !lookup.isSuccess || lookup.data) {
      return;
    }

    const attemptedUrl = buildBusinessPublicUrlFromSegments({
      state,
      city,
      territorySlug,
      slug,
    });
    logPageNotFound({
      entityType: "business",
      identifier: slug,
      attemptedUrl,
    });
  }, [state, city, territorySlug, slug, lookup.isSuccess, lookup.data]);

  if (!hasCanonicalSegments || (lookup.isSuccess && !lookup.data)) {
    return (
      <NoticePage
        title="Empresa não encontrada"
        primary={{ label: "Ver empresas", to: "/empresas" }}
      >
        Ela pode ter mudado de endereço ou saído do Achegue-se.
      </NoticePage>
    );
  }

  if (lookup.isPending) {
    return <NoticeLoading label="Carregando empresa…" />;
  }

  if (lookup.error) {
    return (
      <NoticePage
        alert
        title="Não foi possível carregar a empresa"
        primary={{
          label: "Tentar novamente",
          onClick: () => void lookup.refetch(),
          busy: lookup.isFetching,
        }}
      >
        A leitura falhou. Isso não quer dizer que ela não exista.
      </NoticePage>
    );
  }

  if (!lookup.data) {
    // Uma resposta nula só é um 404 após query.isSuccess; os outros estados
    // são tratados acima. Este ramo impede que dados indefinidos sejam exibidos.
    return null;
  }

  if (!BusinessDetailComponent) {
    logger.error("[BusinessCanonicalRoute] BusinessDetailComponent não informado.");
    return null;
  }

  return <BusinessDetailComponent businessId={lookup.data.id} />;
}
