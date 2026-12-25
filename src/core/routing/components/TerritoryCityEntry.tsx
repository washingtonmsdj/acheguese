/**
 * TerritoryCityEntry
 *
 * Entrada da cidade de lançamento. A URL existe e permanece indexável — é o
 * endereço que recebe Salvador quando a cobertura crescer —, mas ainda não é
 * um portal: não oferece Empresas, Mapa nem Busca no escopo da cidade inteira.
 * Ela apenas declara a cobertura atual e leva para o território que está no ar.
 */

import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";
import { AchegueMark } from "@/shared/components/branding/AchegueMark";
import "@/core/community-feed/styles/communityIdentity.css";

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

      <main tabIndex={-1} data-skip-target className="community-scope min-h-[100dvh] bg-territory-surface">
        <div className="mx-auto flex w-[min(100%_-_2rem,34rem)] flex-col gap-5 py-8">
          <Link to="/" className="flex min-h-11 items-center gap-2 text-xl font-medium" aria-label="Achegue-se — início">
            <AchegueMark className="h-7 w-7 fill-territory-brand" />
            achegue-se
          </Link>
          <h1 className="mt-6 text-balance text-territory-ink text-[2rem] font-semibold leading-[1.12] tracking-[-0.02em]">
            Por enquanto, {communityTarget}.
          </h1>
          <p className="text-territory-muted-strong">
            O Achegue-se começou por um território só: {memberList}. Os outros
            bairros de {cityName} entram aos poucos.
          </p>
          <Link
            to={communityPath}
            className="flex min-h-12 items-center justify-center rounded-full bg-territory-brand px-6 py-3 text-center font-semibold !text-[hsl(var(--on-brand))] hover:bg-territory-brand-strong"
          >
            Ir para {communityTarget}
          </Link>
        </div>
      </main>
    </>
  );
}
