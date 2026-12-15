/**
 * ClassifiedsListagemSection - Listagem principal de anúncios/vendedores
 * 
 * SSOT: Section modular e reutilizável
 * Sem gambiarras: Props tipadas e código limpo
 */

import { AnimatePresence, motion } from "framer-motion";
import { MOTION_DURATION_S } from '@/shared/constants/motion';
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
              <AdsGrid
                classificados={classificados}
                isLoading={isLoading}
                isFetchingNextPage={isFetchingNextPage}
                hasNextPage={hasNextPage}
                onLoadMore={onLoadMore}
                onClassificadoClick={onClassificadoClick}
              />
            </motion.div>
          ) : (
            <motion.div
              key="vendedores"
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              transition={{ duration: MOTION_DURATION_S.normal }}
            >
              <SellersGrid vendedores={vendedores} isLoading={isLoading} />
            </motion.div>
          )}
        </AnimatePresence>
      </section>
    </>
  );
}


