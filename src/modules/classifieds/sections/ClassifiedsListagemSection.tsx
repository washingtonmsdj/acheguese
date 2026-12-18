/**
 * ClassifiedsListagemSection - Listagem principal de anúncios/vendedores
 * 
 * SSOT: Section modular e reutilizável
 * Sem gambiarras: Props tipadas e código limpo
 */

import { AnimatePresence, motion } from "framer-motion";
import { MOTION_DURATION_S } from '@/shared/constants/motion';
import { Button } from "@/shared/components/ui/button";
import { ClassifiedsViewToggle } from "@/modules/classifieds/components/ClassifiedsViewToggle";
import { AdsGrid, SellersGrid } from "../components/grids";
import type { ClassifiedsListagemSectionProps } from "./types";

export function ClassifiedsListagemSection({
  viewMode,
  onViewModeChange,
  classificados,
  vendedores,
  adsCount,
  sellersCount,
  isLoading,
  isFetchingNextPage,
  hasNextPage,
  onLoadMore,
  onClassificadoClick,
  anunciosError,
  onRetryAnuncios,
  vendedoresError,
  onRetryVendedores,
}: ClassifiedsListagemSectionProps) {
  return (
    <>
      {/* View Toggle */}
      <div className="px-4 mt-5 mb-3">
        <ClassifiedsViewToggle
          mode={viewMode}
          onChange={onViewModeChange}
          adsCount={adsCount}
          sellersCount={sellersCount}
        />
      </div>

      {/* Main Content */}
      <section
        id="classificados-listagem"
        className="px-4 pb-4 flex-1"
        aria-label={
          viewMode === "anuncios" ? "Todos os anúncios" : "Vendedores"
        }
      >
        <AnimatePresence mode="wait">
          {viewMode === "anuncios" ? (
            <motion.div
              key="anuncios"
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 10 }}
              transition={{ duration: MOTION_DURATION_S.normal }}
            >
              {anunciosError ? (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4"
                >
                  <p className="text-sm text-muted-foreground">
                    Não foi possível carregar os anúncios. Isso não
                    significa que não há anúncios na sua região.
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onRetryAnuncios?.()}
                  >
                    Tentar novamente
                  </Button>
                </div>
              ) : (
              <AdsGrid
                classificados={classificados}
                isLoading={isLoading}
                isFetchingNextPage={isFetchingNextPage}
                hasNextPage={hasNextPage}
                onLoadMore={onLoadMore}
                onClassificadoClick={onClassificadoClick}
              />
              )}
            </motion.div>
          ) : (
            <motion.div
              key="vendedores"
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              transition={{ duration: MOTION_DURATION_S.normal }}
            >
              {vendedoresError ? (
                <div className="flex flex-col items-center py-16 text-center">
                  <p className="text-sm font-semibold text-foreground">
                    Não foi possível carregar os vendedores
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Verifique sua conexão e tente novamente.
                  </p>
                  {onRetryVendedores && (
                    <button
                      type="button"
                      onClick={onRetryVendedores}
                      className="mt-4 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
                    >
                      Tentar novamente
                    </button>
                  )}
                </div>
              ) : (
                <SellersGrid vendedores={vendedores} isLoading={isLoading} />
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </section>
    </>
  );
}


