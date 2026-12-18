/**
 * DeliveryAreaForm — Formulário de área de entrega
 *
 * Permite criar/editar área de entrega.
 * SSOT: Usa useDeliveryAreas hook
 */

import { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Textarea } from '@/shared/components/ui/textarea';
import { Switch } from '@/shared/components/ui/switch';
import { MapPin, Save, X } from 'lucide-react';
import type { DeliveryArea } from '@/core/business/services/GastronomyDeliveryAreaService';
import {
  buildDeliveryAreaFormFields,
  judgeDeliveryAreaForm,
  type DeliveryAreaFormErrors,
  type DeliveryAreaFormFields,
} from './deliveryAreaFormValues';

interface DeliveryAreaFormProps {
  area?: DeliveryArea | null;
  onSave: (data: {
    name: string;
    description?: string | null;
    delivery_fee: number;
    minimum_order_value?: number | null;
    estimated_time_min?: number;
    is_active?: boolean;
  }) => void;
  onCancel: () => void;
  isSaving?: boolean;
}

export function DeliveryAreaForm({
  area,
  onSave,
  onCancel,
  isSaving = false,
}: DeliveryAreaFormProps) {
  const [formData, setFormData] = useState<DeliveryAreaFormFields>(() =>
    buildDeliveryAreaFormFields(area),
  );
  const [errors, setErrors] = useState<DeliveryAreaFormErrors>({});

  // Preenche form se estiver editando
  useEffect(() => {
    if (area) {
      setFormData(buildDeliveryAreaFormFields(area));
      setErrors({});
    }
  }, [area]);

  const updateField = <K extends keyof DeliveryAreaFormFields>(
    field: K,
    value: DeliveryAreaFormFields[K],
  ) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // Ausencia nao vira zero/30: invalido bloqueia e mostra o erro,
    // sem chamar onSave (nada de entrega gratis ou tempo inventados).
    const judgement = judgeDeliveryAreaForm(formData);
    if (judgement.ok === false) {
      setErrors(judgement.errors);
      return;
    }
    setErrors({});
    onSave(judgement.data);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MapPin className="w-5 h-5" />
          {area ? 'Editar Área de Entrega' : 'Nova Área de Entrega'}
        </CardTitle>
        <CardDescription>
          Configure os detalhes da área de entrega
        </CardDescription>
      </CardHeader>

      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Nome */}
          <div className="space-y-2">
            <Label htmlFor="name">
              Nome da Área <span className="text-destructive">*</span>
            </Label>
            <Input className="h-11"
              id="name"
              placeholder="Ex: Centro, Zona Sul, Bairro X"
              value={formData.name}
              onChange={(e) => updateField('name', e.target.value)}
              aria-required="true"
              aria-invalid={!!errors.name}
            />
            {errors.name && (
              <p role="alert" className="text-sm text-destructive">{errors.name}</p>
            )}
          </div>

          {/* Descrição */}
          <div className="space-y-2">
            <Label htmlFor="description">Descrição (opcional)</Label>
            <Textarea
              id="description"
              placeholder="Descreva a área de entrega..."
              value={formData.description}
              onChange={(e) => updateField('description', e.target.value)}
              rows={2}
            />
          </div>

          {/* Taxa de Entrega */}
          <div className="space-y-2">
            <Label htmlFor="delivery-fee">
              Taxa de Entrega (R$) <span className="text-destructive">*</span>
            </Label>
            <Input className="h-11"
              id="delivery-fee"
              type="number"
              inputMode="decimal"
              placeholder="0.00"
              value={formData.delivery_fee}
              onChange={(e) => updateField('delivery_fee', e.target.value)}
              aria-required="true"
              aria-invalid={!!errors.delivery_fee}
            />
            {errors.delivery_fee && (
              <p role="alert" className="text-sm text-destructive">{errors.delivery_fee}</p>
            )}
            <p className="text-sm text-muted-foreground">
              Taxa padrão para todos os bairros desta área
            </p>
          </div>

          {/* Pedido Mínimo */}
          <div className="space-y-2">
            <Label htmlFor="minimum-order">Pedido Mínimo (R$, opcional)</Label>
            <Input className="h-11"
              id="minimum-order"
              type="number"
              inputMode="decimal"
              placeholder="Ex: 20.00"
              value={formData.minimum_order_value}
              onChange={(e) => updateField('minimum_order_value', e.target.value)}
              aria-invalid={!!errors.minimum_order_value}
            />
            {errors.minimum_order_value && (
              <p role="alert" className="text-sm text-destructive">
                {errors.minimum_order_value}
              </p>
            )}
            <p className="text-sm text-muted-foreground">
              Valor mínimo do pedido para esta área
            </p>
          </div>

          {/* Tempo Estimado */}
          <div className="space-y-2">
            <Label htmlFor="estimated-time">
              Tempo Estimado (minutos) <span className="text-destructive">*</span>
            </Label>
            <Input className="h-11"
              id="estimated-time"
              type="number"
              inputMode="numeric"
              placeholder="30"
              value={formData.estimated_time_min}
              onChange={(e) => updateField('estimated_time_min', e.target.value)}
              aria-required="true"
              aria-invalid={!!errors.estimated_time_min}
            />
            {errors.estimated_time_min && (
              <p role="alert" className="text-sm text-destructive">
                {errors.estimated_time_min}
              </p>
            )}
            <p className="text-sm text-muted-foreground">
              Tempo médio de entrega para esta área
            </p>
          </div>

          {/* Ativa */}
          <div className="flex items-center justify-between p-4 border rounded-lg">
            <div className="space-y-0.5">
              <Label htmlFor="is-active">Área Ativa</Label>
              <p className="text-sm text-muted-foreground">
                Desative para pausar entregas nesta área
              </p>
            </div>
            <Switch
              className="relative after:absolute after:inset-x-0 after:-inset-y-2.5 after:rounded-full after:content-['']"
              id="is-active"
              checked={formData.is_active}
              onCheckedChange={(checked) => updateField('is_active', checked)}
            />
          </div>

          {/* Ações */}
          <div className="flex gap-3">
            <Button
              type="submit"
              disabled={isSaving || !formData.name.trim()}
              className="flex-1"
            >
              <Save className="w-4 h-4 mr-2" />
              {isSaving ? 'Salvando...' : area ? 'Atualizar' : 'Criar Área'}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={onCancel}
              disabled={isSaving}
            >
              <X className="w-4 h-4 mr-2" />
              Cancelar
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

