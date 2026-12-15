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
import { ArrowRight, MapPin } from "lucide-react";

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

      <main tabIndex={-1} data-skip-target className="mx-auto flex min-h-[70vh] w-[min(100%_-_2.5rem,34rem)] flex-col items-start justify-center gap-5 py-16">
        <span className="inline-flex items-center gap-2 rounded-full border border-territory-border bg-territory-surface px-3 py-1 text-[0.6875rem] font-semibold uppercase tracking-[0.12em] text-territory-muted">
          <MapPin aria-hidden="true" className="h-3.5 w-3.5" />
          {cityName}
        </span>

        <div className="space-y-3">
          <h1 className="font-heading text-[2rem] font-bold leading-[1.08] tracking-[-0.03em] text-territory-ink">
            Por enquanto, {communityTarget}.
          </h1>
          <p className="text-sm leading-relaxed text-territory-muted">
            O Achegue-se começou por um território só, formado por {memberList}.
            Os demais bairros de {cityName} entram aos poucos, conforme forem
            integrados.
          </p>
        </div>

        <Link
          to={communityPath}
          className="inline-flex min-h-11 items-center gap-2 rounded-territory bg-territory-sun px-5 text-sm font-semibold text-territory-ink transition-colors hover:brightness-95"
        >
          Ir para {communityTarget}
          <ArrowRight aria-hidden="true" className="h-4 w-4" />
        </Link>
      </main>
    </>
  );
}
