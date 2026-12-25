/**
 * TerritoryCityEntry
 *
 * Entrada da cidade de lançamento. A URL existe e permanece indexável — é o
 * endereço que recebe Salvador quando a cobertura crescer —, mas ainda não é
 * um portal: não oferece Empresas, Mapa nem Busca no escopo da cidade inteira.
 * Ela apenas declara a cobertura atual e leva para o território que está no ar.
 */

import { Helmet } from "react-helmet-async";
import { NoticePage } from "@/shared/components/states/NoticePage";

interface TerritoryCityEntryProps {
  cityName: string;
  communityName: string;
  communityArticle?: "o" | "a" | null;
  communityPath: string;
  memberLabels: readonly string[];
}

export function TerritoryCityEntry({
  cityName,
  communityName,
  communityArticle,
  communityPath,
  memberLabels,
}: TerritoryCityEntryProps) {
  const communityTarget = communityArticle
    ? `${communityArticle} ${communityName}`
    : communityName;
  const memberList =
    memberLabels.length > 1
      ? `${memberLabels.slice(0, -1).join(", ")} e ${memberLabels.at(-1)}`
      : (memberLabels[0] ?? "");

  return (
    <>
      <Helmet>
        <title>{`${cityName} | Achegue-se`}</title>
        <meta
          name="description"
          content={`O Achegue-se está no ar ${communityTarget}, em ${cityName}. Os demais bairros entram conforme forem integrados.`}
        />
      </Helmet>

      <NoticePage
        title={`Por enquanto, ${communityTarget}.`}
        primary={{ label: `Ir para ${communityTarget}`, to: communityPath }}
      >
        O Achegue-se começou por um território só: {memberList}. Os outros
        bairros de {cityName} entram aos poucos.
      </NoticePage>
    </>
  );
}
