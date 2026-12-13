/**
 * DistanceBadge - Badge de distância
 * 
 * Mostra distância formatada em km ou metros.
 * 
 * @module core/geospatial/components
 */

import React from 'react';
import { Badge } from '@/shared/components/ui/badge';
import { MapPin } from 'lucide-react';
import { formatDistanceBadge } from './distanceBadgeFormat';

export interface DistanceBadgeProps {
  /** Distância em metros; ausente/inválida mostra "Distância não informada" */
  distanceMeters: number | null | undefined;
  /** Mostrar ícone */
  showIcon?: boolean;
  /** Classe CSS adicional */
  className?: string;
}

/**
 * Badge que mostra distância formatada
 * 
 * @example
 * ```tsx
 * <DistanceBadge distanceMeters={1500} />
 * // Exibe: "1.5 km"
 * 
 * <DistanceBadge distanceMeters={500} />
 * // Exibe: "500 m"
 * ```
 */
export function DistanceBadge({
  distanceMeters,
  showIcon = true,
  className = '',
}: DistanceBadgeProps) {
  return (
    <Badge variant="outline" className={`text-muted-foreground ${className}`}>
      {showIcon && <MapPin className="w-3 h-3 mr-1" />}
      {formatDistanceBadge(distanceMeters)}
    </Badge>
  );
}
