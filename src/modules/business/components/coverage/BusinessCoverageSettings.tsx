import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { COVERAGE_VALIDATION, CoverageType } from '@/core/coverage';
import type { CoverageDefinition } from '@/core/coverage';
import { Label } from '@/shared/components/ui/label';
import { Slider } from '@/shared/components/ui/slider';
import { useConfirmActionDialog } from '@/shared/hooks/useConfirmActionDialog';
import {
  businessCoverageQueryKeys,
  useBusinessCoverage,
} from '../../hooks/useBusinessCoverage';
import { businessCoverageService } from '../../services';

interface BusinessCoverageSettingsProps {
  businessDataId: string;
  locationId: string | null;
  className?: string;
}

// Contrato do raio (CoverageService): 1–100 km. A lista só afirma o que os
// dados provam — tipo fora do contrato não vira "Bairro", raio inválido ou
// ausente não é exibido cru e território sem nome é declarado, nunca em
// branco. A remoção segue disponível para o gestor limpar a área inválida.
function coverageAreaLabel(coverage: {
  coverage_type: string;
  radius_km: number | null;
}): string {
  if (coverage.coverage_type === CoverageType.RADIUS) {
    const radiusKm = coverage.radius_km;
    return typeof radiusKm === 'number' &&
      Number.isFinite(radiusKm) &&
      radiusKm >= COVERAGE_VALIDATION.MIN_RADIUS_KM &&
      radiusKm <= COVERAGE_VALIDATION.MAX_RADIUS_KM
      ? `Até ${String(radiusKm).replace('.', ',')} km`
      : 'Raio de cobertura inválido';
  }
  if (coverage.coverage_type === CoverageType.CITY) return 'Cidade inteira';
  if (coverage.coverage_type === CoverageType.DISTRICT) return 'Bairro';
  return 'Tipo de cobertura não reconhecido';
}

function coverageLocationLabel(locationName: string): string {
  return locationName.trim() || 'Território não informado';
}
// Contrato do raio: SSOT em COVERAGE_VALIDATION (@/core/coverage), o
// mesmo que o CoverageService valida. Sem raio salvo válido, o slider
// parte do padrão do contrato — nunca do valor de outra empresa.
const DEFAULT_RADIUS_KM = COVERAGE_VALIDATION.DEFAULT_RADIUS_KM;
const MIN_RADIUS_KM = COVERAGE_VALIDATION.MIN_RADIUS_KM;
const MAX_RADIUS_KM = COVERAGE_VALIDATION.MAX_RADIUS_KM;

export function BusinessCoverageSettings({
  businessDataId,
  locationId,
  className,
}: BusinessCoverageSettingsProps) {
  const queryClient = useQueryClient();
  const { confirm, ConfirmDialog } = useConfirmActionDialog();
  const { coverageAreas, isLoading, isError } = useBusinessCoverage(businessDataId);
  const currentBusinessDataIdRef = useRef(businessDataId);
  currentBusinessDataIdRef.current = businessDataId;

  const currentRadius = useMemo(
    () =>
      coverageAreas.find(
        ({ coverage }) =>
          coverage.coverage_type === CoverageType.RADIUS &&
          coverage.location_id === locationId,
      ),
    [coverageAreas, locationId],
  );

  // A Central troca de empresa sem remontar a tela: o rascunho do raio
  // tem dono (empresa + território). Sem rascunho do dono atual, vale o
  // raio salvo dele — ou o padrão, se não houver um válido. Um refetch
  // das áreas também não descarta a edição ainda não salva.
  const draftOwner = `${businessDataId}:${locationId ?? ''}`;
  const [radiusDraft, setRadiusDraft] = useState<{
    owner: string;
    value: number;
  } | null>(null);
  const savedRadiusKm = currentRadius?.coverage.radius_km;
  const radiusKm =
    radiusDraft?.owner === draftOwner
      ? radiusDraft.value
      : savedRadiusKm != null &&
          Number.isFinite(savedRadiusKm) &&
          savedRadiusKm >= MIN_RADIUS_KM &&
          savedRadiusKm <= MAX_RADIUS_KM
        ? savedRadiusKm
        : DEFAULT_RADIUS_KM;

  const refreshCoverage = () =>
    queryClient.invalidateQueries({ queryKey: businessCoverageQueryKeys.all });

  const saveMutation = useMutation({
    mutationFn: (input: {
      ownerBusinessDataId: string;
      definitions: CoverageDefinition[];
    }) =>
      businessCoverageService.setBusinessCoverage(
        input.ownerBusinessDataId,
        input.definitions,
      ),
    onSuccess: async (_data, input) => {
      await refreshCoverage();
      if (currentBusinessDataIdRef.current === input.ownerBusinessDataId) {
        toast.success('Área de atendimento atualizada.');
      }
    },
    onError: (_error, input) => {
      if (currentBusinessDataIdRef.current === input.ownerBusinessDataId) {
        toast.error('Não foi possível salvar a área de atendimento.');
      }
    },
  });

  const removeMutation = useMutation({
    mutationFn: (input: { ownerBusinessDataId: string; coverageId: string }) =>
      businessCoverageService.removeBusinessCoverage(
        input.ownerBusinessDataId,
        input.coverageId,
      ),
    onSuccess: async (_data, input) => {
      await refreshCoverage();
      if (currentBusinessDataIdRef.current === input.ownerBusinessDataId) {
        toast.success('Área de atendimento removida.');
      }
    },
    onError: (_error, input) => {
      if (currentBusinessDataIdRef.current === input.ownerBusinessDataId) {
        toast.error('Não foi possível remover a área de atendimento.');
      }
    },
  });

  const savePendingForCurrent =
    saveMutation.isPending &&
    saveMutation.variables?.ownerBusinessDataId === businessDataId;
  const removePendingForCurrent =
    removeMutation.isPending &&
    removeMutation.variables?.ownerBusinessDataId === businessDataId;

  const handleSave = () => {
    if (!locationId) return;
    const retained: CoverageDefinition[] = coverageAreas
      .filter(({ coverage }) => coverage.id !== currentRadius?.coverage.id)
      .map(({ coverage }) => ({
        coverage_type: coverage.coverage_type,
        location_id: coverage.location_id,
        radius_km: coverage.radius_km ?? undefined,
        is_primary: false,
      }));
    saveMutation.mutate({
      ownerBusinessDataId: businessDataId,
      definitions: [
        ...retained,
        {
          coverage_type: CoverageType.RADIUS,
          location_id: locationId,
          radius_km: radiusKm,
          is_primary: true,
        },
      ],
    });
  };

  const handleRemove = async (coverageId: string) => {
    const ownerBusinessDataId = businessDataId;
    const accepted = await confirm({
      title: 'Remover área de atendimento',
      description: 'A empresa deixa de aparecer para quem está nessa área.',
      confirmLabel: 'Remover',
      variant: 'destructive',
    });

    // Confirmacao aberta na empresa anterior nao remove nada na atual.
    if (accepted && currentBusinessDataIdRef.current === ownerBusinessDataId) {
      removeMutation.mutate({ ownerBusinessDataId, coverageId });
    }
  };

  return (
    <>
      <div className={["biz-group", className].filter(Boolean).join(" ")}>
        <div>
          <h3 className="biz-heading">Até onde você atende</h3>
          <p className="biz-hint">A distância conta a partir do bairro da empresa.</p>
        </div>
        {isLoading ? (
          <p className="biz-hint" role="status">Carregando área de atendimento…</p>
        ) : isError ? (
          <p className="biz-error" role="alert">Não foi possível carregar a área de atendimento.</p>
        ) : (
          <>
            {coverageAreas.length > 0 ? (
              <ul aria-label="Áreas de atendimento">
                {coverageAreas.map(({ coverage, location_name }) => (
                  <li key={coverage.id} className="flex min-h-14 items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="break-words font-medium">{coverageLocationLabel(location_name)}</p>
                      <p className="biz-hint">
                        {coverageAreaLabel(coverage)}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="grid h-11 w-11 flex-none place-items-center text-territory-muted hover:text-destructive"
                      aria-label={`Remover área de ${coverageLocationLabel(location_name)}`}
                      disabled={removePendingForCurrent || savePendingForCurrent}
                      onClick={() => handleRemove(coverage.id)}
                    >
                      <Trash2 className="h-5 w-5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}

            {locationId ? (
              <div className="grid gap-4">
                <div className="flex items-center justify-between gap-3">
                  <Label htmlFor="business-coverage-radius">Distância de atendimento</Label>
                  <output className="font-semibold text-territory-brand">{radiusKm} km</output>
                </div>
                <Slider
                  id="business-coverage-radius"
                  min={MIN_RADIUS_KM}
                  max={MAX_RADIUS_KM}
                  step={1}
                  value={[radiusKm]}
                  onValueChange={([value]) => {
                    if (value != null) setRadiusDraft({ owner: draftOwner, value });
                  }}
                  aria-label="Distância de atendimento em quilômetros"
                />
                <button
                  type="button"
                  className="biz-button justify-self-start"
                  data-quiet
                  disabled={savePendingForCurrent || removePendingForCurrent}
                  onClick={handleSave}
                >
                  {savePendingForCurrent ? 'Salvando…' : 'Salvar distância'}
                </button>
              </div>
            ) : (
              <p className="biz-hint">Escolha primeiro o bairro da empresa.</p>
            )}
          </>
        )}
      </div>
      <ConfirmDialog />
    </>
  );
}
