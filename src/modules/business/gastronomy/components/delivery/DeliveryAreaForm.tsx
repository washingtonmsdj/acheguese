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
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    delivery_fee: '',
    minimum_order_value: '',
    estimated_time_min: '30',
    is_active: true,
  });

  // Preenche form se estiver editando
  useEffect(() => {
    if (area) {
      setFormData({
        name: area.name,
        description: area.description || '',
        delivery_fee: String(area.delivery_fee),
        minimum_order_value: area.minimum_order_value?.toString() || '',
        estimated_time_min: String(area.estimated_time_min),
        is_active: area.is_active,
      });
    }
  }, [area]);

  // Taxa não informada nunca vira entrega grátis: campo vazio/inválido
  // bloqueia o salvamento; zero explícito é entrega grátis intencional.
  const deliveryFee =
    formData.delivery_fee.trim() === ''
      ? NaN
      : parseFloat(formData.delivery_fee);
  const isDeliveryFeeValid =
    Number.isFinite(deliveryFee) && deliveryFee >= 0;

  // Tempo apagado nunca ressuscita 30: campo vazio/inválido bloqueia
  // o salvamento; o valor digitado é o valor salvo.
  const estimatedTime =
    formData.estimated_time_min.trim() === ''
      ? NaN
      : parseInt(formData.estimated_time_min, 10);
  const isEstimatedTimeValid =
    Number.isFinite(estimatedTime) && estimatedTime >= 1;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDeliveryFeeValid || !isEstimatedTimeValid) return;

    // Limpar opcional manda null explícito: undefined é omitido no
    // update e a coluna velha sobreviveria com toast de sucesso.
    onSave({
      name: formData.name,
      description: formData.description.trim() || null,
      delivery_fee: deliveryFee,
      minimum_order_value: formData.minimum_order_value.trim()
        ? parseFloat(formData.minimum_order_value)
        : null,
      estimated_time_min: estimatedTime,
      is_active: formData.is_active,
    });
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
              onChange={(e) =>
                setFormData((prev) => ({ ...prev, name: e.target.value }))
              }
              required
            />
          </div>

          {/* Descrição */}
          <div className="space-y-2">
            <Label htmlFor="description">Descrição (opcional)</Label>
            <Textarea
              id="description"
              placeholder="Descreva a área de entrega..."
              value={formData.description}
              onChange={(e) =>
                setFormData((prev) => ({ ...prev, description: e.target.value }))
              }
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
              min="0"
              step="0.01"
              placeholder="0.00"
              value={formData.delivery_fee}
              onChange={(e) =>
                setFormData((prev) => ({
                  ...prev,
                  delivery_fee: e.target.value,
                }))
              }
              required
            />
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
              min="0"
              step="0.01"
              placeholder="Ex: 20.00"
              value={formData.minimum_order_value}
              onChange={(e) =>
                setFormData((prev) => ({
                  ...prev,
                  minimum_order_value: e.target.value,
                }))
              }
            />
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
              min="1"
              step="5"
              placeholder="30"
              value={formData.estimated_time_min}
              onChange={(e) =>
                setFormData((prev) => ({
                  ...prev,
                  estimated_time_min: e.target.value,
                }))
              }
              required
            />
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
              onCheckedChange={(checked) =>
                setFormData((prev) => ({ ...prev, is_active: checked }))
              }
            />
          </div>

          {/* Ações */}
          <div className="flex gap-3">
            <Button
              type="submit"
              disabled={isSaving || !formData.name || !isDeliveryFeeValid || !isEstimatedTimeValid}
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

