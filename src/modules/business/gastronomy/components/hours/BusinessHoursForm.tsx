/**
 * BusinessHoursForm — Formulário de horários da semana
 *
 * Permite configurar horário de abertura/fechamento para cada dia.
 * SSOT: Usa useBusinessHours hook
 */

import { useEffect, useRef, useState } from 'react';
import { useBusinessHours } from '../../hooks';
import { DAY_NAMES } from '@/core/business';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Switch } from '@/shared/components/ui/switch';
import { Clock, Save } from 'lucide-react';

interface DayHours {
  day_of_week: number;
  opens_at: string;
  closes_at: string;
  is_closed: boolean;
}

interface BusinessHoursFormProps {
  businessId: string;
}

function updateDayHoursField(
  day: DayHours,
  field: keyof DayHours,
  value: string | boolean,
): DayHours {
  switch (field) {
    case 'opens_at':
      return { ...day, opens_at: String(value) };
    case 'closes_at':
      return { ...day, closes_at: String(value) };
    case 'is_closed':
      return { ...day, is_closed: Boolean(value) };
    case 'day_of_week':
      return { ...day, day_of_week: Number(value) };
  }

  return day;
}

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function toEditedHours(
  hours: Array<{ day_of_week: number; opens_at: string; closes_at: string; is_closed: boolean }>,
): DayHours[] {
  // Sem nenhum horário salvo: modelo inicial visível para o gestor ajustar
  // e salvar explicitamente. Com horários parciais, dia ausente é fechado
  // (mesma semântica do RPC is_business_open_now), nunca aberto inventado.
  const unconfigured = hours.length === 0;
  return Array.from({ length: 7 }, (_, i) => {
    const existing = hours.find((h) => h.day_of_week === i);
    return {
      day_of_week: i,
      opens_at: existing?.opens_at?.slice(0, 5) || '08:00',
      closes_at: existing?.closes_at?.slice(0, 5) || '18:00',
      is_closed: existing ? existing.is_closed : !unconfigured,
    };
  });
}

export function BusinessHoursForm({ businessId }: BusinessHoursFormProps) {
  const { hours, isLoading, error, refetch, setBulkHours, isSettingHours } =
    useBusinessHours(businessId);

  const [editedHours, setEditedHours] = useState<DayHours[]>(() => toEditedHours([]));
  const [validationError, setValidationError] = useState<string | null>(null);
  // Hidrata uma vez por empresa: refetch/invalidação não apaga edição em curso.
  const hydratedForRef = useRef<string | null>(null);

  useEffect(() => {
    if (hours && hydratedForRef.current !== businessId) {
      hydratedForRef.current = businessId;
      setEditedHours(toEditedHours(hours));
    }
  }, [hours, businessId]);

  const handleDayChange = (dayIndex: number, field: keyof DayHours, value: string | boolean) => {
    setValidationError(null);
    setEditedHours((prev) =>
      prev.map((day) =>
        day.day_of_week === dayIndex ? updateDayHoursField(day, field, value) : day
      )
    );
  };

  const handleSave = () => {
    // Sem leitura confirmada (ou com erro) salvar gravaria o padrão por cima do real.
    if (error || hours === undefined) return;
    const invalidDay = editedHours.find(
      (day) =>
        !day.is_closed &&
        (!TIME_PATTERN.test(day.opens_at) ||
          !TIME_PATTERN.test(day.closes_at) ||
          day.opens_at === day.closes_at),
    );
    if (invalidDay) {
      setValidationError(
        `${DAY_NAMES[invalidDay.day_of_week]}: informe abertura e fechamento válidos e diferentes.`,
      );
      return;
    }
    setValidationError(null);
    setBulkHours(editedHours);
  };

  const handleCopyToAll = (dayIndex: number) => {
    const source = editedHours.at(dayIndex);
    if (!source) return;
    setEditedHours((prev) =>
      prev.map((day) => ({
        ...day,
        opens_at: source.opens_at,
        closes_at: source.closes_at,
        is_closed: source.is_closed,
      }))
    );
  };

  if (isLoading) {
    return (
      <Card>
        <CardContent className="py-8">
          <p className="text-center text-muted-foreground">Carregando horários...</p>
        </CardContent>
      </Card>
    );
  }

  // Erro de leitura ≠ semana vazia: não exibir o padrão como se fosse o real
  // nem oferecer salvar (sobrescreveria os horários cadastrados).
  if (error && hours === undefined) {
    return (
      <Card>
        <CardContent className="py-8 space-y-4 text-center">
          <p role="alert" className="text-destructive">
            Não foi possível carregar os horários. Eles não são exibidos para não
            serem sobrescritos por engano.
          </p>
          <Button variant="outline" onClick={() => void refetch()}>
            Tentar novamente
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Clock className="w-5 h-5" />
          Horários da Semana
        </CardTitle>
        <CardDescription>
          Configure os horários de funcionamento para cada dia
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {error && (
          <div role="alert" className="flex items-center justify-between gap-4 text-sm text-destructive">
            <span>Não foi possível atualizar os horários; salvar está bloqueado até recarregar.</span>
            <Button variant="outline" size="sm" onClick={() => void refetch()}>
              Tentar novamente
            </Button>
          </div>
        )}
        {editedHours.map((day) => (
          <div key={day.day_of_week} className="space-y-3 pb-4 border-b last:border-0">
            <div className="flex items-center justify-between">
              <Label className="text-base font-medium">
                {DAY_NAMES[day.day_of_week]}
              </Label>
              <div className="flex items-center gap-2">
                <Label htmlFor={`closed-${day.day_of_week}`} className="text-sm text-muted-foreground">
                  Fechado
                </Label>
                <Switch
              className="relative after:absolute after:inset-x-0 after:-inset-y-2.5 after:rounded-full after:content-['']"
                  id={`closed-${day.day_of_week}`}
                  checked={day.is_closed}
                  onCheckedChange={(checked) =>
                    handleDayChange(day.day_of_week, 'is_closed', checked)
                  }
                />
              </div>
            </div>

            {!day.is_closed && (
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor={`opens-${day.day_of_week}`} className="text-sm">
                    Abre às
                  </Label>
                  <Input className="h-11"
                    id={`opens-${day.day_of_week}`}
                    type="time"
                    value={day.opens_at}
                    onChange={(e) =>
                      handleDayChange(day.day_of_week, 'opens_at', e.target.value)
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`closes-${day.day_of_week}`} className="text-sm">
                    Fecha às
                  </Label>
                  <Input className="h-11"
                    id={`closes-${day.day_of_week}`}
                    type="time"
                    value={day.closes_at}
                    onChange={(e) =>
                      handleDayChange(day.day_of_week, 'closes_at', e.target.value)
                    }
                  />
                </div>
              </div>
            )}

            <Button
              variant="ghost"
              size="sm"
              onClick={() => handleCopyToAll(day.day_of_week)}
              className="h-11 text-xs"
            >
              Copiar para todos os dias
            </Button>
          </div>
        ))}

        {validationError && (
          <p className="text-sm text-destructive" role="alert">
            {validationError}
          </p>
        )}

        <Button
          onClick={handleSave}
          disabled={isSettingHours || Boolean(error) || hours === undefined}
          className="w-full"
        >
          <Save className="w-4 h-4 mr-2" />
          {isSettingHours ? 'Salvando...' : 'Salvar Horários'}
        </Button>
      </CardContent>
    </Card>
  );
}
