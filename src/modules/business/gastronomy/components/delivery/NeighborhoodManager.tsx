/**
 * NeighborhoodManager — Gestão de bairros de uma área
 *
 * Permite adicionar e remover bairros.
 * SSOT: Usa useDeliveryNeighborhoods hook
 */

import { useState } from 'react';
import { useDeliveryNeighborhoods } from '../../hooks';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Badge } from '@/shared/components/ui/badge';
import { ConfirmActionDialog } from '@/shared/components/ConfirmActionDialog';
import { MapPin, Plus, Trash2, X } from 'lucide-react';
import type { DeliveryArea, DeliveryNeighborhood } from '@/core/business/services/GastronomyDeliveryAreaService';
import { formatBrl } from '../../utils/currency';
import {
  judgeNeighborhoodForm,
  type NeighborhoodFormErrors,
  type NeighborhoodFormFields,
} from './neighborhoodFormValues';

interface NeighborhoodManagerProps {
  area: DeliveryArea;
  onClose: () => void;
}

export function NeighborhoodManager({ area, onClose }: NeighborhoodManagerProps) {
  const {
    neighborhoods,
    isLoading,
    error,
    refetch,
    addNeighborhoodAsync,
    deleteNeighborhoodAsync,
    isAdding,
    isDeleting,
  } = useDeliveryNeighborhoods(area.id);

  const [isAddingState, setIsAddingState] = useState(false);
  const [neighborhoodToDelete, setNeighborhoodToDelete] = useState<DeliveryNeighborhood | null>(null);
  const [formData, setFormData] = useState<NeighborhoodFormFields>({
    neighborhood_name: '',
    city: '',
    state: '',
    custom_delivery_fee: '',
    custom_minimum_order: '',
    custom_estimated_time: '',
  });
  const [formErrors, setFormErrors] = useState<NeighborhoodFormErrors>({});

  const updateField = <K extends keyof NeighborhoodFormFields>(
    field: K,
    value: NeighborhoodFormFields[K],
  ) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    setFormErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const handleAdd = async () => {
    const judgement = judgeNeighborhoodForm(formData);
    if (judgement.ok === false) {
      setFormErrors(judgement.errors);
      return;
    }
    setFormErrors({});
    // So limpa/fecha apos sucesso (I-E5); falha preserva o formulario.
    try {
      await addNeighborhoodAsync(judgement.data);
    } catch {
      return;
    }
    setFormData({
      neighborhood_name: '',
      city: '',
      state: '',
      custom_delivery_fee: '',
      custom_minimum_order: '',
      custom_estimated_time: '',
    });
    setIsAddingState(false);
  };

  const handleConfirmDelete = async () => {
    if (!neighborhoodToDelete) return;
    try {
      await deleteNeighborhoodAsync(neighborhoodToDelete.id);
      setNeighborhoodToDelete(null);
    } catch {
      // Dialogo permanece aberto p/ retry (ConfirmActionDialog assincrono).
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <MapPin className="w-5 h-5" />
              Bairros - {area.name}
            </CardTitle>
            <CardDescription>
              Gerencie os bairros atendidos por esta área
            </CardDescription>
          </div>
          <Button variant="ghost" size="icon" className="h-11 w-11" aria-label="Fechar" onClick={onClose}>
            <X className="w-4 h-4" />
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-6">
        {/* Informações da área */}
        <div className="p-4 bg-muted rounded-lg space-y-2">
          <p className="text-sm font-medium">Configurações Padrão da Área:</p>
          <div className="grid grid-cols-3 gap-4 text-sm">
            <div>
              <p className="text-muted-foreground">Taxa</p>
              <p className="font-medium">{formatBrl(area.delivery_fee)}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Mínimo</p>
              <p className="font-medium">
                {area.minimum_order_value
                  ? formatBrl(area.minimum_order_value)
                  : 'Sem mínimo'}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Tempo</p>
              <p className="font-medium">{area.estimated_time_min} min</p>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Bairros herdam essas configurações, mas podem ter valores customizados
          </p>
        </div>

        {/* Lista de bairros */}
        {isLoading ? (
          <p className="text-center text-muted-foreground py-8">
            Carregando bairros...
          </p>
        ) : error ? (
          <div className="text-center py-8 space-y-3" role="alert">
            <p className="text-muted-foreground">
              Não foi possível carregar os bairros desta área.
            </p>
            <Button variant="outline" onClick={() => void refetch()}>
              Tentar novamente
            </Button>
          </div>
        ) : neighborhoods && neighborhoods.length > 0 ? (
          <div className="space-y-2">
            <p className="text-sm font-medium">
              {neighborhoods.length} bairro(s) cadastrado(s)
            </p>
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {neighborhoods.map((n) => (
                <div
                  key={n.id}
                  className="flex items-start justify-between p-3 border rounded-lg"
                >
                  <div className="flex-1">
                    <p className="font-medium">{n.neighborhood_name}</p>
                    <p className="text-sm text-muted-foreground">
                      {n.city} - {n.state}
                    </p>
                    {(n.custom_delivery_fee != null ||
                      n.custom_minimum_order != null ||
                      n.custom_estimated_time != null) && (
                      <div className="flex gap-2 mt-2">
                        {n.custom_delivery_fee != null && (
                          <Badge variant="secondary" className="text-xs">
                            Taxa: {formatBrl(n.custom_delivery_fee)}
                          </Badge>
                        )}
                        {n.custom_minimum_order != null && (
                          <Badge variant="secondary" className="text-xs">
                            Mín: {formatBrl(n.custom_minimum_order)}
                          </Badge>
                        )}
                        {n.custom_estimated_time != null && (
                          <Badge variant="secondary" className="text-xs">
                            {n.custom_estimated_time} min
                          </Badge>
                        )}
                      </div>
                    )}
                  </div>
                  <Button
                    variant="ghost"
                    size="icon" className="h-11 w-11"
                    aria-label={`Excluir bairro ${n.neighborhood_name}`}
                    onClick={() => setNeighborhoodToDelete(n)}
                    disabled={isDeleting}
                  >
                    <Trash2 className="w-4 h-4 text-destructive" />
                  </Button>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-center text-muted-foreground py-8">
            Nenhum bairro cadastrado ainda
          </p>
        )}

        {/* Formulário de adicionar */}
        {isAddingState ? (
          <div className="space-y-4 p-4 border rounded-lg bg-muted/50">
            <div className="flex items-center justify-between">
              <h4 className="font-medium">Adicionar Bairro</h4>
              <Button
                variant="ghost"
                size="icon" className="h-11 w-11"
                aria-label="Fechar formulário"
                onClick={() => setIsAddingState(false)}
              >
                <X className="w-4 h-4" />
              </Button>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2 col-span-2">
                <Label htmlFor="neighborhood-name">
                  Nome do Bairro <span className="text-destructive">*</span>
                </Label>
                <Input className="h-11"
                  id="neighborhood-name"
                  placeholder="Ex: Centro"
                  value={formData.neighborhood_name}
                  onChange={(e) => updateField('neighborhood_name', e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="city">
                  Cidade <span className="text-destructive">*</span>
                </Label>
                <Input className="h-11"
                  id="city"
                  placeholder="Ex: São Paulo"
                  value={formData.city}
                  onChange={(e) => updateField('city', e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="state">
                  Estado (UF) <span className="text-destructive">*</span>
                </Label>
                <Input className="h-11"
                  id="state"
                  placeholder="Ex: SP"
                  maxLength={2}
                  value={formData.state}
                  onChange={(e) =>
                    updateField('state', e.target.value.toUpperCase())
                  }
                />
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium">
                Configurações Customizadas (opcional)
              </p>
              <p className="text-xs text-muted-foreground">
                Deixe em branco para usar os valores padrão da área
              </p>
            </div>

            <div className="grid grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label htmlFor="custom-fee">Taxa (R$)</Label>
                <Input className="h-11"
                  id="custom-fee"
                  type="text"
                  inputMode="decimal"
                  placeholder={area.delivery_fee.toFixed(2)}
                  value={formData.custom_delivery_fee}
                  onChange={(e) => updateField('custom_delivery_fee', e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="custom-minimum">Mínimo (R$)</Label>
                <Input className="h-11"
                  id="custom-minimum"
                  type="text"
                  inputMode="decimal"
                  placeholder={area.minimum_order_value?.toFixed(2) || '0.00'}
                  value={formData.custom_minimum_order}
                  onChange={(e) => updateField('custom_minimum_order', e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="custom-time">Tempo (min)</Label>
                <Input className="h-11"
                  id="custom-time"
                  type="text"
                  inputMode="numeric"
                  placeholder={area.estimated_time_min.toString()}
                  value={formData.custom_estimated_time}
                  onChange={(e) => updateField('custom_estimated_time', e.target.value)}
                />
              </div>
            </div>

            {Object.values(formErrors).some(Boolean) && (
              <div role="alert" className="space-y-1">
                {Object.values(formErrors)
                  .filter(Boolean)
                  .map((message) => (
                    <p key={message} className="text-sm text-destructive">
                      {message}
                    </p>
                  ))}
              </div>
            )}

            <Button
              onClick={handleAdd}
              disabled={isAdding}
              className="w-full"
            >
              {isAdding ? 'Adicionando...' : 'Adicionar Bairro'}
            </Button>
          </div>
        ) : (
          <Button
            onClick={() => setIsAddingState(true)}
            variant="outline"
            className="w-full"
          >
            <Plus className="w-4 h-4 mr-2" />
            Adicionar Bairro
          </Button>
        )}

        <ConfirmActionDialog
          open={!!neighborhoodToDelete}
          onOpenChange={(open) => {
            if (!open) setNeighborhoodToDelete(null);
          }}
          title="Remover bairro"
          description={`O bairro "${neighborhoodToDelete?.neighborhood_name ?? ''}" deixará de ser atendido por esta área.`}
          confirmLabel="Remover bairro"
          onConfirm={handleConfirmDelete}
          disabled={isDeleting}
        />
      </CardContent>
    </Card>
  );
}
