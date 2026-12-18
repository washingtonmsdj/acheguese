/**
 * MapLocationControl - Controle de localização GPS unificado
 *
 * Combina:
 * - Botão de solicitar localização
 * - Indicador de precisão GPS
 * - Status de carregamento
 * - Feedback visual de qualidade do sinal
 *
 * Fail-closed: precisão só é afirmada quando provada (número finito > 0),
 * o sinal verde exige precisão abaixo do limiar SSOT, erro/permissão negada
 * vencem qualquer localização anterior e fechar um alerta nunca esconde o
 * próximo erro.
 */

import { useEffect, useState } from 'react';
import { LocateFixed, Loader2, X } from 'lucide-react';
import { Button } from '@/shared/components/ui/button';
import { cn } from '@/shared/utils/cn';
import { GEOLOCATION_RUNTIME } from '@/shared/config/geolocation';
import type { LocationControlConfig } from './types';

interface MapLocationControlProps extends LocationControlConfig {
  onRequestLocation: () => void;
  isLoading?: boolean;
  accuracy?: number;
  hasLocation?: boolean;
  isHighAccuracy?: boolean;
  className?: string;
  error?: string | null;
  permissionDenied?: boolean;
}

function formatAccuracy(meters: number): string {
  if (meters >= 1000) return `±${(meters / 1000).toFixed(1).replace('.', ',')} km`;
  // Teto, nunca piso: ±12,2 m não vira ±12 m mais preciso que o provado.
  return `±${Math.ceil(meters)}m`;
}

export function MapLocationControl({
  onRequestLocation,
  isLoading = false,
  accuracy,
  hasLocation = false,
  isHighAccuracy = false,
  showAccuracy = true,
  className,
  error,
  permissionDenied = false,
}: MapLocationControlProps) {
  const loading = isLoading === true;
  const blocked = permissionDenied === true;
  const errorMessage = typeof error === 'string' ? error.trim() : '';
  const hasError = errorMessage.length > 0 || (Boolean(error) && typeof error !== 'string');
  const alertKey = hasError || blocked ? `${blocked ? 'denied' : 'error'}:${errorMessage}` : null;
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);

  // Alerta resolvido limpa o fechamento: o mesmo erro, se voltar, é mostrado.
  useEffect(() => {
    if (alertKey === null) setDismissedKey(null);
  }, [alertKey]);

  const provenAccuracy =
    typeof accuracy === 'number' && Number.isFinite(accuracy) && accuracy > 0
      ? accuracy
      : null;
  // Erro/bloqueio vencem localização anterior: nada de "encontrada" nem badge.
  const locationProven = hasLocation === true && !hasError && !blocked;
  const highAccuracyProven =
    locationProven &&
    isHighAccuracy === true &&
    provenAccuracy !== null &&
    provenAccuracy < GEOLOCATION_RUNTIME.highAccuracyThresholdMeters;
  const canRequest = typeof onRequestLocation === 'function';
  const showAlert = alertKey !== null && dismissedKey !== alertKey && !loading;

  return (
    <div className={cn('relative flex flex-col items-end gap-2', className)}>
      {/* Botão de localização */}
      <Button
        variant="default"
        size="icon"
        onClick={() => {
          if (!canRequest || loading) return;
          setDismissedKey(alertKey);
          onRequestLocation();
        }}
        disabled={loading || !canRequest}
        className={cn(
          'h-11 w-11 shadow-lg shrink-0 bg-white hover:bg-gray-50 text-gray-700 border border-gray-200',
          locationProven && 'text-blue-600 border-blue-300',
          loading && 'opacity-70'
        )}
        aria-label="Minha localização"
        aria-busy={loading}
        title={!canRequest ? 'Localização indisponível' : loading ? 'Buscando sua localização…' : locationProven ? 'Centralizar e atualizar minha localização' : 'Usar minha localização'}
      >
        {loading ? (
          <Loader2 className="h-5 w-5 animate-spin" />
        ) : (
          <LocateFixed className="h-5 w-5" />
        )}
      </Button>

      {/* Indicador de precisão: só com precisão provada */}
      {showAccuracy === true && locationProven && provenAccuracy !== null && (
        <div title="Precisão informada pelo GPS" className="bg-white border border-gray-200 rounded-lg px-2 py-1 text-xs shadow-lg flex items-center gap-1.5">
          <div
            className={cn(
              'w-2 h-2 rounded-full shrink-0',
              highAccuracyProven ? 'bg-green-500' : 'bg-yellow-500'
            )}
          />
          <span className="text-gray-700 font-medium whitespace-nowrap">
            {formatAccuracy(provenAccuracy)}
          </span>
        </div>
      )}
      <span className="sr-only" role="status">{loading ? 'Buscando sua localização' : locationProven ? 'Localização encontrada. Mapa centralizado.' : ''}</span>
      {showAlert ? (
        <div role="alert" className="w-56 max-w-[calc(100vw-4rem)] rounded-xl border border-gray-200 bg-white p-3 text-xs leading-relaxed text-gray-700 shadow-lg">
          <div className="flex items-center justify-between gap-2">
            <strong>{blocked ? 'Localização bloqueada' : 'Não foi possível localizar'}</strong>
            <button type="button" aria-label="Fechar aviso de localização" onClick={() => setDismissedKey(alertKey)} className="grid h-11 w-11 shrink-0 place-items-center"><X className="h-4 w-4" /></button>
          </div>
          <p>{blocked ? 'Permita a localização nas configurações deste site no navegador. Depois, toque novamente em Minha localização.' : 'Confira se a localização do aparelho está ativada e tente novamente.'}</p>
        </div>
      ) : null}
    </div>
  );
}
