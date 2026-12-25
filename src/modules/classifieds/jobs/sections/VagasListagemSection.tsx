/**
 * VagasListagemSection - Listagem de vagas
 * 
 * SSOT: Section modular
 * Sem gambiarras: Props tipadas
 */

import { Zap, Star, ChevronDown, Loader2 } from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Separator } from "@/shared/components/ui/separator";
import { VagaCard } from "../components/VagaCard";
import {
  VagasLoading,
  VagasEmpty,
  VagasError,
  VagasSectionError,
} from "../components/VagasStates";
import type { VagasListagemSectionProps } from "./types";

export function VagasListagemSection({
  vagas,
  vagasUrgentes,
  vagasDestaque,
  isErrorUrgentes,
  onRetryUrgentes,
  isErrorDestaque,
  onRetryDestaque,
  total,
  hasMore,
  isLoading,
  isError,
  isFetchingNextPage,
  isFetchNextPageError,
  hasActiveFilters,
  clearFilters,
  onRetry,
  fetchNextPage,
  onVagaClick,
}: VagasListagemSectionProps) {
  // Estados de loading/error/empty
  if (isLoading) {
    return <VagasLoading />;
  }

  if (isError) {
    // Retry da query (onda 280), nao reload da pagina inteira.
    return <VagasError onRetry={onRetry} />;
  }

  if (vagas.length === 0) {
    return (
      <VagasEmpty hasFilters={hasActiveFilters} onClearFilters={clearFilters} />
    );
  }

  return (
    <div className="space-y-6">
      {isErrorUrgentes && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 w-full">
          <VagasSectionError label="as vagas urgentes" hasStaleData={vagasUrgentes.length > 0} onRetry={onRetryUrgentes} />
        </section>
      )}
      {isErrorDestaque && !hasActiveFilters && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 w-full">
          <VagasSectionError label="as vagas em destaque" hasStaleData={vagasDestaque.length > 0} onRetry={onRetryDestaque} />
        </section>
      )}
      {/* Vagas Urgentes */}
      {vagasUrgentes.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 w-full">
          <div className="bg-destructive/5 border border-destructive/20 rounded-xl p-5">
            <div className="flex items-center gap-2 mb-4">
              <Zap className="h-5 w-5 text-destructive" />
              <h2 className="text-lg font-bold text-foreground">
                Vagas Urgentes
              </h2>
              <Badge variant="secondary">{vagasUrgentes.length}</Badge>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {vagasUrgentes.map((vaga) => (
                <VagaCard
                  key={vaga.id}
                  vaga={vaga as never}
                  variant="compact"
                  onClick={() => onVagaClick(vaga.slug)}
                />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Grid de vagas */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 w-full">
        {/* Vagas em Destaque (quando não há filtros) */}
        {!hasActiveFilters && vagasDestaque.length > 0 && (
          <div className="mb-6">
            <div className="flex items-center gap-2 mb-3">
              <Star className="h-4 w-4 text-warning" />
              <span className="text-sm font-medium text-muted-foreground">
                Destaques
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {vagasDestaque.map((vaga) => (
                <VagaCard
                  key={vaga.id}
                  vaga={vaga as never}
                  variant="compact"
                  onClick={() => onVagaClick(vaga.slug)}
                />
              ))}
            </div>
            <Separator className="my-6" />
          </div>
        )}

        {/* Todas as vagas */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {vagas.map((vaga) => (
            <VagaCard
              key={vaga.id}
              vaga={vaga as never}
              variant="list"
              onClick={() => onVagaClick(vaga.slug)}
            />
          ))}
        </div>

        {/* Parcialidade sinalizada (onda 285B): lista truncada nunca
            se apresenta como inteira; erro da página seguinte mantém
            o que carregou e oferece retry, sem fingir fim de lista. */}
        {(hasMore || isFetchNextPageError) && (
          <div className="mt-8 flex flex-col items-center gap-3">
            <p className="text-sm text-muted-foreground" role="status">
              Mostrando {vagas.length} de {total} vagas
            </p>
            {isFetchNextPageError ? (
              <div
                role="alert"
                className="flex flex-col items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-center"
              >
                <p className="text-sm text-foreground">
                  Não foi possível carregar mais vagas. As vagas acima já
                  carregadas continuam disponíveis.
                </p>
                <Button
                  onClick={() => fetchNextPage()}
                  disabled={isFetchingNextPage}
                  variant="outline"
                  size="lg"
                >
                  Tentar novamente
                </Button>
              </div>
            ) : (
              <Button
                onClick={() => fetchNextPage()}
                disabled={isFetchingNextPage}
                variant="outline"
                size="lg"
                className="gap-2"
              >
                {isFetchingNextPage ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Carregando...
                  </>
                ) : (
                  <>
                    Ver mais vagas
                    <ChevronDown className="h-4 w-4" />
                  </>
                )}
              </Button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
