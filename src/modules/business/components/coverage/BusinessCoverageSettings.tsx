import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { COVERAGE_VALIDATION, CoverageType } from '@/core/coverage';
import type { CoverageDefinition } from '@/core/coverage';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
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
      ? `Raio de ${String(radiusKm).replace('.', ',')} km`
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
        toast.success('Area de cobertura atualizada.');
      }
    },
    onError: (_error, input) => {
      if (currentBusinessDataIdRef.current === input.ownerBusinessDataId) {
        toast.error('Nao foi possivel atualizar a cobertura.');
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
        toast.success('Area de cobertura removida.');
      }
    },
    onError: (_error, input) => {
      if (currentBusinessDataIdRef.current === input.ownerBusinessDataId) {
        toast.error('Nao foi possivel remover a cobertura.');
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
      title: 'Remover area de cobertura',
      description: 'A empresa deixara de aparecer como disponivel nessa area.',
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
      <Card className={className}>
        <CardHeader>
          <CardTitle>Area de cobertura</CardTitle>
          <CardDescription>
            Defina onde a empresa atende a partir do territorio principal cadastrado.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {isLoading ? (
            <div className="flex min-h-24 items-center justify-center" aria-label="Carregando cobertura">
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            </div>
          ) : isError ? (
            <p className="text-sm text-destructive">
              Nao foi possivel carregar as areas de cobertura.
            </p>
          ) : (
            <>
              {coverageAreas.length > 0 ? (
                <div className="space-y-2">
                  <Label>Areas configuradas</Label>
                  {coverageAreas.map(({ coverage, location_name }) => (
                    <div
                      key={coverage.id}
                      className="flex min-h-12 items-center justify-between gap-3 rounded-md border px-3 py-2"
                    >
                      <div className="min-w-0 text-sm">
                        <p className="truncate font-medium">
                          {coverageLocationLabel(location_name)}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {coverageAreaLabel(coverage)}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Remover cobertura de ${coverageLocationLabel(location_name)}`}
                        disabled={removePendingForCurrent || savePendingForCurrent}
                        onClick={() => handleRemove(coverage.id)}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>
                  ))}
                </div>
              ) : null}

              {locationId ? (
                <div className="space-y-4 border-t pt-5">
                  <div className="flex items-center justify-between gap-3">
                    <Label htmlFor="business-coverage-radius">Raio de atendimento</Label>
                    <output className="text-sm font-semibold text-primary">{radiusKm} km</output>
                  </div>
                  <Slider
                    id="business-coverage-radius"
                    min={MIN_RADIUS_KM}
                    max={MAX_RADIUS_KM}
                    step={1}
                    value={[radiusKm]}
                    onValueChange={([value]) => {
                      if (value != null) {
                        setRadiusDraft({ owner: draftOwner, value });
                      }
                    }}
                    aria-label="Raio de atendimento em quilometros"
                  />
                  <Button
                    type="button"
                    className="w-full"
                    disabled={savePendingForCurrent || removePendingForCurrent}
                    onClick={handleSave}
                  >
                    {savePendingForCurrent ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Save className="mr-2 h-4 w-4" aria-hidden="true" />
                    )}
                    Salvar raio
                  </Button>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Defina o territorio principal da empresa antes de configurar a cobertura.
                </p>
              )}
            </>
          )}
        </CardContent>
      </Card>
      <ConfirmDialog />
    </>
  );
}
