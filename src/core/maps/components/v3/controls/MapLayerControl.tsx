/**
 * MapLayerControl - Controle de camadas do mapa
 *
 * Suporta modo controlado (visibleLayers + onLayerToggle) e não-controlado.
 * Usa getLayerConfig (SSOT: markerConfig.ts) para cores e labels.
 *
 * Fail-closed (onda 326B): config chega em runtime e pode estar malformada.
 * Camada fora do union MapLayerKey nunca vira botão (o fallback de label do
 * SSOT apresentava qualquer string como camada real e o toggle a emitia ao
 * pai); visibleLayers malformado ou valor não-boolean nunca é coagido para
 * "visível" (ex.: user_location: "false" era afirmado visível); enabled só
 * vale como === true; controlado sem callback válido não finge alternar.
 */

import { useState, useCallback, useEffect, useMemo } from 'react';
import { Layers } from 'lucide-react';
import { cn } from '@/shared/utils/cn';
import { getLayerConfig } from '@/core/maps/config/markerConfig';
import type { MapLayerKey } from '@/core/maps/types/core';
import type { LayerControlConfig } from './types';

interface MapLayerControlProps extends LayerControlConfig {
  className?: string;
}

/** Espelha o union MapLayerKey (types/core.ts) para validar em runtime. */
function isKnownMapLayerKey(value: unknown): value is MapLayerKey {
  switch (value) {
    case 'businesses':
    case 'gastronomy':
    case 'services':
    case 'classifieds':
    case 'events':
    case 'alerts':
    case 'professionals':
    case 'tourist_points':
    case 'mobility':
    case 'user_location':
    case 'service_areas':
    case 'boundaries':
      return true;
    default:
      return false;
  }
}

/** Só camadas provadas, sem duplicidade, na ordem pedida. */
function provenLayerKeys(layers: unknown): MapLayerKey[] {
  if (!Array.isArray(layers)) {
    return [];
  }
  const seen = new Set<MapLayerKey>();
  const proven: MapLayerKey[] = [];
  for (const layer of layers) {
    if (isKnownMapLayerKey(layer) && !seen.has(layer)) {
      seen.add(layer);
      proven.push(layer);
    }
  }
  return proven;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Visibilidade externa provada: boolean, ou ausência (contrato do runtime:
 * camada sem entrada é visível). Valor presente não-boolean = não provado.
 */
function getExternalVisibility(
  externalVisible: Record<string, unknown>,
  key: MapLayerKey,
): boolean | null {
  const entry = Object.entries(externalVisible).find(
    ([entryKey]) => entryKey === key,
  );
  if (!entry) {
    return true;
  }
  return typeof entry[1] === 'boolean' ? entry[1] : null;
}

export function MapLayerControl({
  enabled,
  layers: layerKeys,
  layout = 'vertical',
  onLayerToggle,
  visibleLayers: externalVisible,
  className,
}: MapLayerControlProps) {
  const provenKeys = useMemo(() => provenLayerKeys(layerKeys), [layerKeys]);
  const provenKeysSignature = provenKeys.join(',');

  // Estado interno — usado apenas quando não há controle externo
  const [internalVisible, setInternalVisible] = useState<Map<string, boolean>>(
    () => new Map(provenKeys.map((layerKey) => [layerKey, true])),
  );

  // Camada removida perde o estado: re-adicionada volta ao padrão visível,
  // nunca ressuscita um "oculto" stale de uma montagem anterior da lista.
  useEffect(() => {
    setInternalVisible((prev) => {
      const next = new Map(
        [...prev].filter(([key]) => provenKeys.includes(key as MapLayerKey)),
      );
      return next.size === prev.size ? prev : next;
    });
    // provenKeysSignature é a identidade estável da lista provada.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provenKeysSignature]);

  const toggleLayer = useCallback(
    (key: MapLayerKey, currentVisibility: boolean) => {
      const next = !currentVisibility;
      if (externalVisible === undefined) {
        setInternalVisible((prev) => {
          const nextState = new Map(prev);
          nextState.set(key, next);
          return nextState;
        });
      }
      if (typeof onLayerToggle === 'function') {
        onLayerToggle(key, next);
      }
    },
    [externalVisible, onLayerToggle],
  );

  if (enabled !== true) {
    return null;
  }

  const externalMalformed =
    externalVisible !== undefined && !isPlainRecord(externalVisible);
  const callbackMalformed =
    onLayerToggle !== undefined && typeof onLayerToggle !== 'function';
  // Controlado sem callback válido não tem como alternar: não finge.
  const canToggle =
    !callbackMalformed &&
    (externalVisible === undefined || typeof onLayerToggle === 'function');

  const shellClassName = cn(
    'bg-card border border-border rounded-xl shadow-lg overflow-hidden',
    typeof className === 'string' ? className : undefined,
  );

  if (provenKeys.length === 0 || externalMalformed) {
    return (
      <div className={shellClassName} role="alert">
        <div className="flex items-center gap-2 px-3 py-2">
          <Layers className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm font-semibold text-foreground">
            Camadas indisponíveis
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      className={shellClassName}
      role="group"
      aria-label="Camadas do mapa"
    >
      <div className="flex items-center gap-2 px-3 py-2 border-b border-border bg-muted">
        <Layers className="h-4 w-4 text-muted-foreground" />
        <span className="text-sm font-semibold text-foreground">Camadas</span>
      </div>

      <div className={cn('p-2', layout === 'horizontal' ? 'flex flex-row gap-1' : 'flex flex-col gap-1')}>
        {provenKeys.map((key) => {
          const visibility =
            externalVisible === undefined
              ? (internalVisible.get(key) ?? true)
              : getExternalVisibility(
                  externalVisible as Record<string, unknown>,
                  key,
                );
          const cfg = getLayerConfig(key);

          if (visibility === null) {
            return (
              <button
                key={key}
                disabled
                className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-muted-foreground border border-transparent cursor-not-allowed"
                aria-pressed={false}
                aria-label={`${cfg.label} indisponível`}
              >
                <span
                  className="w-3 h-3 rounded-full shrink-0 border border-white opacity-40"
                  style={{ backgroundColor: cfg.color }}
                />
                <span className="whitespace-nowrap">{cfg.label}</span>
              </button>
            );
          }

          const isVisible = visibility;
          return (
            <button
              key={key}
              onClick={() => toggleLayer(key, isVisible)}
              disabled={!canToggle}
              className={cn(
                'flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all',
                isVisible
                  ? 'bg-accent text-foreground border border-blue-200'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground border border-transparent',
                !canToggle && 'cursor-not-allowed opacity-60',
              )}
              aria-pressed={isVisible}
              aria-label={`${isVisible ? 'Ocultar' : 'Mostrar'} ${cfg.label}`}
            >
              <span
                className="w-3 h-3 rounded-full shrink-0 transition-opacity border border-white"
                style={{ backgroundColor: cfg.color, opacity: isVisible ? 1 : 0.4 }}
              />
              <span className="whitespace-nowrap">{cfg.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
