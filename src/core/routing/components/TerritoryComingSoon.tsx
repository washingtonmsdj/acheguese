/**
 * TerritoryComingSoon
 *
 * Território reconhecido, porém fora do recorte de lançamento. Não abrimos um
 * portal sem conteúdo nem redirecionamos em silêncio: dizemos que o bairro
 * ainda não foi integrado e oferecemos o território que já está no ar.
 *
 * A página não é indexável — só entra no sitemap o que já foi integrado.
 */

import { Helmet } from "react-helmet-async";
import { NoticePage } from "@/shared/components/states/NoticePage";

interface TerritoryComingSoonProps {
  territoryName: string;
  communityName: string;
  communityArticle?: "o" | "a" | null;
  communityPath: string;
}

export function TerritoryComingSoon({
  territoryName,
  communityName,
  communityArticle,
  communityPath,
}: TerritoryComingSoonProps) {
  const communityTarget = communityArticle
    ? `${communityArticle} ${communityName}`
    : communityName;
  return (
    <>
      <Helmet>
        <title>{`${territoryName} em breve | Achegue-se`}</title>
        <meta name="robots" content="noindex,follow" />
      </Helmet>

      <NoticePage
        title={`${territoryName} ainda não está no ar.`}
        primary={{ label: `Ir para ${communityTarget}`, to: communityPath }}
      >
        O Achegue-se começou por um território menor e os outros entram aos
        poucos. Enquanto isso, conheça o que já está funcionando.
      </NoticePage>
    </>
  );
}
