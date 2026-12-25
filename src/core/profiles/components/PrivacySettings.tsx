/**
 * PRIVACY SETTINGS - FASE 6
 * Componente para configurar privacidade granular do perfil.
 * Fonte: ARQUITETURA_MULTI_PERFIL_DEFINITIVA.md v3.0
 */

import { useState } from 'react';
import { MultiProfileService } from '../services/multi-profile';
import type { Profile } from '../services/multi-profile/types';
import { Switch } from '@/shared/components/ui/switch';
import { Label } from '@/shared/components/ui/label';
import { Button } from '@/shared/components/ui/button';
import { useToast } from '@/shared/hooks/use-toast';
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";
import { isEffectivelyPublicProfile } from "../utils/profileVisibility";

interface PrivacySettingsProps {
  profile: Profile;
  onUpdate?: (profile: Profile) => void;
}

interface PrivacySettingsState {
  is_public: boolean;
}

// Só `is_public` tem leitor público (view `public_profiles`). Os antigos
// toggles show_contact_email/show_phone/show_*_links prometiam exibição
// que nenhuma superfície pública faz — removidos em vez de fingir efeito.
function getInitialSettings(profile: Profile): PrivacySettingsState {
  return { is_public: isEffectivelyPublicProfile(profile.is_public) };
}

export function PrivacySettings({ profile, onUpdate }: PrivacySettingsProps) {
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const [settings, setSettings] = useState<PrivacySettingsState>(() => getInitialSettings(profile));

  const handleSave = async () => {
    setSaving(true);

    try {
      const result = await MultiProfileService.updateProfile(profile.id, settings);

      if (result.success && result.data) {
        toast({
          title: 'Configurações salvas',
          description: 'Suas configurações de privacidade foram atualizadas.',
        });
        onUpdate?.(result.data);
      } else {
        throw new Error(result.error || 'Não foi possível salvar as configurações.');
      }
    } catch (error: unknown) {
      toast({
        title: 'Erro ao salvar',
        description: getFriendlyErrorMessage(error, 'Não foi possível salvar as configurações.'),
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  const initialSettings = getInitialSettings(profile);
  const hasChanges = JSON.stringify(settings) !== JSON.stringify(initialSettings);

  return (
    <div className="space-y-6">
      <div>
        <h3 className="mb-4 text-lg font-semibold">Configurações de Privacidade</h3>
        <p className="mb-6 text-sm text-muted-foreground">
          Controle se o seu perfil aparece publicamente. E-mail, telefone e vínculos não são exibidos na página pública.
        </p>
      </div>

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="space-y-0.5">
            <Label htmlFor="is_public">Perfil Público</Label>
            <p className="text-sm text-muted-foreground">
              Seu perfil pode ser encontrado e visualizado por qualquer pessoa.
            </p>
          </div>
          <Switch
            id="is_public"
            checked={settings.is_public}
            onCheckedChange={(checked) => setSettings({ ...settings, is_public: checked })}
          />
        </div>

      </div>

      <div className="flex justify-end border-t pt-4">
        <Button onClick={handleSave} disabled={!hasChanges || saving}>
          {saving ? 'Salvando...' : 'Salvar Alterações'}
        </Button>
      </div>
    </div>
  );
}
