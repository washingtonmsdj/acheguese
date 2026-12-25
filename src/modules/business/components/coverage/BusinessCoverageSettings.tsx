import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { CoverageType } from '@/core/coverage';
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

export function BusinessCoverageSettings({
  businessDataId,
  locationId,
  className,
}: BusinessCoverageSettingsProps) {
  const queryClient = useQueryClient();
  const { confirm, ConfirmDialog } = useConfirmActionDialog();
  const { coverageAreas, isLoading, isError } = useBusinessCoverage(businessDataId);
  const [radiusKm, setRadiusKm] = useState(10);

  const currentRadius = useMemo(
    () =>
      coverageAreas.find(
        ({ coverage }) =>
          coverage.coverage_type === CoverageType.RADIUS &&
          coverage.location_id === locationId,
      ),
    [coverageAreas, locationId],
  );

  useEffect(() => {
    if (currentRadius?.coverage.radius_km) {
      setRadiusKm(currentRadius.coverage.radius_km);
    }
  }, [currentRadius]);

  const refreshCoverage = () =>
    queryClient.invalidateQueries({ queryKey: businessCoverageQueryKeys.all });

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!locationId) throw new Error('A empresa precisa de um território principal.');

      const retained: CoverageDefinition[] = coverageAreas
        .filter(({ coverage }) => coverage.id !== currentRadius?.coverage.id)
        .map(({ coverage }) => ({
          coverage_type: coverage.coverage_type,
          location_id: coverage.location_id,
          radius_km: coverage.radius_km ?? undefined,
          is_primary: false,
        }));

      return businessCoverageService.setBusinessCoverage(businessDataId, [
        ...retained,
        {
          coverage_type: CoverageType.RADIUS,
          location_id: locationId,
          radius_km: radiusKm,
          is_primary: true,
        },
      ]);
    },
    onSuccess: async () => {
      await refreshCoverage();
      toast.success('Área de atendimento atualizada.');
    },
    onError: () => toast.error('Não foi possível salvar a área de atendimento.'),
  });

  const removeMutation = useMutation({
    mutationFn: (coverageId: string) =>
      businessCoverageService.removeBusinessCoverage(businessDataId, coverageId),
    onSuccess: async () => {
      await refreshCoverage();
      toast.success('Área de atendimento removida.');
    },
    onError: () => toast.error('Não foi possível remover a área de atendimento.'),
  });

  const handleRemove = async (coverageId: string) => {
    const accepted = await confirm({
      title: 'Remover área de atendimento',
      description: 'A empresa deixa de aparecer para quem está nessa área.',
      confirmLabel: 'Remover',
      variant: 'destructive',
    });

    if (accepted) removeMutation.mutate(coverageId);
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
                      <p className="break-words font-medium">{location_name}</p>
                      <p className="biz-hint">
                        {coverage.coverage_type === CoverageType.RADIUS
                          ? `Até ${coverage.radius_km} km`
                          : coverage.coverage_type === CoverageType.CITY
                            ? 'Cidade inteira'
                            : 'Bairro'}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="grid h-11 w-11 flex-none place-items-center text-territory-muted hover:text-destructive"
                      aria-label={`Remover cobertura de ${location_name}`}
                      disabled={removeMutation.isPending || saveMutation.isPending}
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
                  min={1}
                  max={100}
                  step={1}
                  value={[radiusKm]}
                  onValueChange={([value]) => setRadiusKm(value)}
                  aria-label="Distância de atendimento em quilômetros"
                />
                <button
                  type="button"
                  className="biz-button justify-self-start"
                  data-quiet
                  disabled={saveMutation.isPending || removeMutation.isPending}
                  onClick={() => saveMutation.mutate()}
                >
                  {saveMutation.isPending ? 'Salvando…' : 'Salvar distância'}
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
