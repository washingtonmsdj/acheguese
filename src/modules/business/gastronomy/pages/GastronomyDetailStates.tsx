import { Link } from "react-router-dom";
import { RefreshCw, UtensilsCrossed } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import { Skeleton } from "@/shared/components/ui/skeleton";

export function GastronomyDetailNotFound({ homeUrl }: { homeUrl: string }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-territory-canvas px-4 text-territory-ink">
      <div className="rounded-full bg-territory-raised p-6 text-territory-muted">
        <UtensilsCrossed className="h-12 w-12" aria-hidden="true" />
      </div>
      <h1 className="mt-6 font-heading text-2xl font-bold">
        Estabelecimento não encontrado
      </h1>
      <p className="mt-2 max-w-md text-center text-territory-muted">
        O endereço informado não pertence a um estabelecimento ativo neste
        território.
      </p>
      <Button
        asChild
        className="mt-6 bg-territory-brand text-territory-on-image hover:bg-territory-brand/90"
      >
        <Link to={homeUrl}>Voltar para gastronomia</Link>
      </Button>
    </div>
  );
}

export function GastronomyDetailLoadError({
  homeUrl,
  onRetry,
}: {
  homeUrl: string;
  onRetry: () => void;
}) {
  return (
    <div
      className="flex min-h-screen flex-col items-center justify-center bg-territory-canvas px-4 text-center text-territory-ink"
      role="alert"
    >
      <div className="rounded-full bg-territory-error/10 p-6 text-territory-error">
        <RefreshCw className="h-12 w-12" aria-hidden="true" />
      </div>
      <h1 className="mt-6 font-heading text-2xl font-bold">
        Não conseguimos carregar este cardápio
      </h1>
      <p className="mt-2 max-w-md text-territory-muted">
        O serviço está temporariamente indisponível. Tente novamente em alguns
        instantes.
      </p>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <Button
          type="button"
          onClick={onRetry}
          className="bg-territory-brand text-territory-on-image hover:bg-territory-brand/90"
        >
          <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
          Tentar novamente
        </Button>
        <Button
          asChild
          variant="outline"
          className="border-territory-border bg-territory-surface text-territory-ink hover:bg-territory-raised"
        >
          <Link to={homeUrl}>Voltar para gastronomia</Link>
        </Button>
      </div>
    </div>
  );
}

export function GastronomyDetailSkeleton() {
  return (
    <div className="min-h-screen bg-territory-canvas">
      <Skeleton className="h-[32vh] min-h-[240px] w-full bg-territory-raised" />
      <div className="mx-auto max-w-7xl space-y-4 px-4 py-8 sm:px-6 lg:px-8">
        <Skeleton className="h-10 w-64 bg-territory-raised" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-40 w-full bg-territory-raised" />
          <Skeleton className="h-40 w-full bg-territory-raised" />
          <Skeleton className="h-40 w-full bg-territory-raised" />
        </div>
      </div>
    </div>
  );
}
