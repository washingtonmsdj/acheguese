/**
 * MapRadiusControl - Controle de raio de busca no mapa
 * 
 * Permite ao usuário filtrar entidades por distância.
 * 
 * @module core/maps/components/v3/controls
 */
import { logger } from '@/shared/utils/logger';
import React, { useEffect, useRef, useState } from 'react';
import { Label } from '@/shared/components/ui/label';
import { Card } from '@/shared/components/ui/card';
export interface MapRadiusControlProps {
  /** Raio inicial em km */
  initialRadius?: number;
  /** Raio mínimo em km */
  minRadius?: number;
  /** Raio máximo em km */
  maxRadius?: number;
  /** Callback para preview do raio (mostra círculo sem buscar) */
  onRadiusPreview?: (radiusKm: number) => void;
  /** Callback quando raio é aplicado (executa busca) */
  onRadiusChange?: (radiusKm: number) => void;
  /** Callback quando filtro é desativado */
  onDisable?: () => void;
  /** Mostrar controle */
  visible?: boolean;
  /** Filtro está ativo */
  isActive?: boolean;
  /** Contadores por tipo */
  counts?: {
    businesses?: number;
    events?: number;
    alerts?: number;
    touristPoints?: number;
    classifieds?: number;
  };
  /** Classe CSS adicional */
  className?: string;
}

/**
 * Controle de raio de busca no mapa
 * 
 * COMPORTAMENTO:
 * - Usuário escolhe o raio em um dropdown/botões
 * - Clica em "Buscar" para ativar
 * - Evita múltiplas requisições durante ajuste
 * 
 * @example
 * ```tsx
 * <MapRadiusControl
 *   initialRadius={2}
 *   minRadius={1}
 *   maxRadius={10}
 *   onRadiusChange={(radius) => {
 *     logger.debug(`Buscar em raio de ${radius} km`);
 *   }}
 * />
 * ```
 */
export function MapRadiusControl({
  initialRadius = 5,
  minRadius = 1,
  maxRadius = 50,
  onRadiusPreview,
  onRadiusChange,
  onDisable,
  visible = true,
  isActive = false,
  counts,
  className = '',
}: MapRadiusControlProps) {
  // Fail-closed (onda 319B): min/max eram ignorados e qualquer
  // initialRadius (NaN, negativo, acima do máximo, string de config)
  // era aplicado e afirmado como busca ativa. Raio só existe se
  // provado: número finito > 0 dentro de limites coerentes.
  const isValidBound = (v: unknown): v is number =>
    typeof v === 'number' && Number.isFinite(v) && v > 0;
  const boundsValid =
    isValidBound(minRadius) && isValidBound(maxRadius) && minRadius <= maxRadius;
  const provenRadius = (v: unknown): number | null =>
    boundsValid && isValidBound(v) && v >= minRadius && v <= maxRadius ? v : null;

  const [selectedRadius, setSelectedRadius] = useState<number | null>(() =>
    provenRadius(initialRadius),
  );

  // O pai é a fonte do raio inicial/ativo: se ele muda, o controle
  // acompanha — nunca afirma como ativo um raio stale.
  const parentRadiusRef = useRef({ initialRadius, minRadius, maxRadius });
  useEffect(() => {
    const prev = parentRadiusRef.current;
    if (
      prev.initialRadius !== initialRadius ||
      prev.minRadius !== minRadius ||
      prev.maxRadius !== maxRadius
    ) {
      parentRadiusRef.current = { initialRadius, minRadius, maxRadius };
      setSelectedRadius(provenRadius(initialRadius));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialRadius, minRadius, maxRadius]);

  // Opções predefinidas, só as dentro dos limites provados.
  const radiusOptions = boundsValid
    ? [1, 2, 5, 10, 15, 20, 30, 50].filter((o) => o >= minRadius && o <= maxRadius)
    : [];
  const controlValid = boundsValid;
  const active = isActive === true;
  const safeClassName = typeof className === 'string' ? className : '';
  const provenCount = (v: unknown): v is number =>
    typeof v === 'number' && Number.isInteger(v) && v >= 0;
  const safeCounts =
    counts && typeof counts === 'object' && !Array.isArray(counts) ? counts : undefined;

  if (visible === false) {
    return null;
  }

  const handleRadiusSelect = (radius: number) => {
    if (provenRadius(radius) === null) return;
    setSelectedRadius(radius);
    if (typeof onRadiusPreview === 'function') onRadiusPreview(radius);
  };

  const handleApply = () => {
    if (selectedRadius === null || typeof onRadiusChange !== 'function') return;
    onRadiusChange(selectedRadius);
  };

  const handleDisable = () => {
    if (typeof onDisable === 'function') onDisable();
  };

  if (!controlValid || visible !== true || (isActive !== undefined && typeof isActive !== 'boolean')) {
    return (
      <Card className={`p-4 bg-card shadow-lg ${safeClassName}`}>
        <p role="alert" className="text-sm text-foreground">
          Raio de busca indisponível.
        </p>
      </Card>
    );
  }

  return (
    <Card className={`p-4 bg-card shadow-lg ${safeClassName}`}>
      <div className="space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between gap-4">
          <Label className="text-sm font-medium text-foreground">
            Raio de busca
          </Label>
          {active && selectedRadius !== null && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-primary border border-blue-200">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse"></span>
              Ativo
            </span>
          )}
        </div>

        {/* Seletor de raio (estilo Facebook) */}
        {!active && (
          <div className="space-y-3">
            <div className="grid grid-cols-4 gap-2">
              {radiusOptions.map((option) => (
                <button
                  key={option}
                  onClick={() => handleRadiusSelect(option)}
                  className={`
                    px-3 py-2 text-sm font-medium rounded-lg transition-all
                    ${selectedRadius === option
                      ? 'bg-primary text-primary-foreground shadow-md'
                      : 'bg-muted text-foreground hover:bg-gray-200'
                    }
                  `}
                >
                  {option} km
                </button>
              ))}
            </div>

            {/* Botão de aplicar */}
            <button
              onClick={handleApply}
              disabled={selectedRadius === null || typeof onRadiusChange !== 'function'}
              className="w-full px-4 py-2.5 text-sm font-medium text-primary-foreground bg-primary hover:bg-primary/90 rounded-lg transition-colors shadow-sm disabled:opacity-50"
            >
              {selectedRadius === null
                ? 'Aplicar busca: selecione um raio'
                : `Aplicar busca em ${selectedRadius} km`}
            </button>
          </div>
        )}

        {/* Informações quando ativo */}
        {active && (
          <div className="space-y-3">
            <div className="bg-accent border border-blue-200 rounded-lg px-3 py-2 space-y-2">
              {selectedRadius === null ? (
                <p role="alert" className="text-xs text-primary">
                  Raio de busca indisponível.
                </p>
              ) : (
                <p className="text-xs text-primary">
                  📍 Mostrando resultados em <strong>{selectedRadius} km</strong>
                </p>
              )}
              
              {/* Contadores por tipo */}
              {safeCounts && selectedRadius !== null && (
                <div className="flex flex-wrap gap-2">
                  {provenCount(safeCounts.businesses) && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-card text-foreground border border-border">
                      🏢 {safeCounts.businesses}
                    </span>
                  )}
                  {provenCount(safeCounts.events) && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-card text-foreground border border-border">
                      📅 {safeCounts.events}
                    </span>
                  )}
                  {provenCount(safeCounts.alerts) && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-card text-foreground border border-border">
                      ⚠️ {safeCounts.alerts}
                    </span>
                  )}
                  {provenCount(safeCounts.touristPoints) && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-card text-foreground border border-border">
                      🏛️ {safeCounts.touristPoints}
                    </span>
                  )}
                  {provenCount(safeCounts.classifieds) && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-card text-foreground border border-border">
                      🛒 {safeCounts.classifieds}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Botão de desativar */}
            <button
              onClick={handleDisable}
              disabled={typeof onDisable !== 'function'}
              className="w-full px-3 py-2 text-sm font-medium text-foreground bg-muted hover:bg-gray-200 rounded-lg transition-colors"
            >
              Desativar filtro
            </button>
          </div>
        )}
      </div>
    </Card>
  );
}
