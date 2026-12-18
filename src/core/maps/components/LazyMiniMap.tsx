import { lazy, Suspense, useMemo, useState, type MouseEvent } from "react";
import { MapPinOff, RefreshCw } from "lucide-react";

import { ErrorBoundary } from "@/shared/components/errors/ErrorBoundary";
import { cn } from "@/shared/utils/cn";

import type { MiniMapProps } from "./MiniMap";

interface LazyMiniMapProps extends MiniMapProps {
  fallbackClassName?: string;
}

/**
 * MiniMap sob demanda com estados honestos:
 * - carregando: placeholder rotulado (role="status"), nunca caixa muda;
 * - erro de chunk/runtime: alerta rotulado com retry, contido aqui — a
 *   falha do mapa não derruba a página nem finge mapa vazio;
 * - retry recria o componente lazy: React.lazy cacheia a rejeição do
 *   import, então reusar a mesma instância repetiria o erro para sempre
 *   sem nunca tentar baixar o chunk de novo.
 */
export function LazyMiniMap({
  className,
  fallbackClassName,
  height = "280px",
  title,
  ...props
}: LazyMiniMapProps) {
  const [attempt, setAttempt] = useState(0);

  const MiniMap = useMemo(
    () =>
      lazy(() =>
        import("./MiniMap").then((module) => ({ default: module.MiniMap })),
      ),
    // Nova tentativa = novo lazy (ver doc acima); attempt é a chave disso.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [attempt],
  );

  const handleRetry = (event: MouseEvent<HTMLButtonElement>) => {
    // Consumidores envolvem o preview em <Link>/overlay clicável: o retry
    // não pode navegar nem disparar a ação do pai.
    event.preventDefault();
    event.stopPropagation();
    setAttempt((current) => current + 1);
  };

  const mapLabel = title ? `mapa de ${title}` : "mapa";

  return (
    <ErrorBoundary
      key={attempt}
      fallback={
        <div
          role="alert"
          className={cn(
            "relative flex w-full flex-wrap items-center justify-center gap-2 bg-muted p-3 text-center text-muted-foreground",
            className,
            fallbackClassName,
          )}
          style={{ height }}
        >
          <MapPinOff className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span className="text-sm font-medium">
            Não foi possível carregar o {mapLabel}.
          </span>
          <button
            type="button"
            onClick={handleRetry}
            aria-label={`Tentar carregar o ${mapLabel} novamente`}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Tentar novamente
          </button>
        </div>
      }
    >
      <Suspense
        fallback={
          <div
            role="status"
            aria-label={`Carregando o ${mapLabel}…`}
            className={cn(
              "relative w-full animate-pulse bg-muted",
              className,
              fallbackClassName,
            )}
            style={{ height }}
          />
        }
      >
        <MiniMap {...props} title={title} className={className} height={height} />
      </Suspense>
    </ErrorBoundary>
  );
}
