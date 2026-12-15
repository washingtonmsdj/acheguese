/**
 * TouristPointCategoryCards — Atalhos visuais por tipo de ponto turístico
 *
 * Segue o padrão de GastronomyCategoryCards.
 */

import { motion } from 'framer-motion';
import { MOTION_DURATION_S } from '@/shared/constants/motion';
import { Check } from 'lucide-react';
import { TOURIST_CATEGORY_SHORTCUTS } from '../types/presentation';
import type { TouristPointCategory } from '../types/categories';

interface Props {
  onCategorySelect: (category: string) => void;
  activeCategory?: string;
}

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.06 } },
};

const itemVariants = {
  hidden: { opacity: 0, scale: 0.9 },
  visible: { opacity: 1, scale: 1, transition: { duration: MOTION_DURATION_S.slow } },
};

export function TouristPointCategoryCards({ onCategorySelect, activeCategory }: Props) {
  return (
    <motion.div
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, margin: '-30px' }}
      variants={containerVariants}
      className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4"
    >
      {TOURIST_CATEGORY_SHORTCUTS.map((cat) => {
        const Icon = cat.icon;

        return (
          <motion.button
            key={cat.id}
            variants={itemVariants}
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.97 }}
            onClick={() =>
              onCategorySelect(activeCategory === cat.categoryFilter ? '' : cat.categoryFilter)
            }
            className={`
              relative group rounded-2xl overflow-hidden aspect-[4/3] cursor-pointer
              border-2 transition-colors duration-200
              ${activeCategory === cat.categoryFilter
                ? 'border-primary ring-2 ring-primary/30'
                : 'border-transparent hover:border-primary/40'
              }
            `}
          >
            <img
              src={cat.image}
              alt={cat.label}
              loading="lazy"
              className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-110"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
            <div className="absolute bottom-0 left-0 right-0 p-3">
              <div className="flex items-center gap-1.5">
                <Icon className="h-4 w-4 text-white drop-shadow-lg" aria-hidden="true" />
                <h3 className="text-white font-bold text-sm sm:text-base leading-tight drop-shadow-lg">
                  {cat.label}
                </h3>
              </div>
              <span className="text-white/70 text-xs">Explorar</span>
            </div>
            {activeCategory === cat.categoryFilter && (
              <div className="absolute top-2 right-2 bg-primary text-primary-foreground rounded-full w-6 h-6 flex items-center justify-center text-xs font-bold">
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              </div>
            )}
          </motion.button>
        );
      })}
    </motion.div>
  );
}
