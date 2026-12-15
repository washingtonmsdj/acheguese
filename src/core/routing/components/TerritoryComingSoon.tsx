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
import { Link } from "react-router-dom";
import { ArrowRight, MapPin } from "lucide-react";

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

      <main tabIndex={-1} data-skip-target className="mx-auto flex min-h-[70vh] w-[min(100%_-_2.5rem,34rem)] flex-col items-start justify-center gap-5 py-16">
        <span className="inline-flex items-center gap-2 rounded-full border border-territory-border bg-territory-surface px-3 py-1 text-[0.6875rem] font-semibold uppercase tracking-[0.12em] text-territory-muted">
          <MapPin aria-hidden="true" className="h-3.5 w-3.5" />
          Em breve
        </span>

        <div className="space-y-3">
          <h1 className="font-heading text-[2rem] font-bold leading-[1.08] tracking-[-0.03em] text-territory-ink">
            {territoryName} ainda não está no ar.
          </h1>
          <p className="text-sm leading-relaxed text-territory-muted">
            O lançamento começou por um território menor. Os demais territórios
            serão integrados por etapas. Enquanto isso, você pode conhecer o
            portal que já está no ar.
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
