/**
 * ProfileUsernameSection
 * Seção de username público para tela de edição de perfil pessoal.
 * O fluxo de confirmacao de salvamento e controlado pela pagina.
 */

import { ProfileIdentityField } from '@/core/public-identity/components/domains/ProfileIdentityField';
import { IdentityImpactNotice } from '@/core/public-identity/components/IdentityImpactNotice';
import { buildPublicProfileUrl } from '@/core/profiles/utils/publicProfileUrl';

interface ProfileUsernameSectionProps {
  username: string;
  onUsernameChange: (value: string) => void;
  originalUsername?: string;
  profileId?: string;
  disabled?: boolean;
}

export function ProfileUsernameSection({
  username,
  onUsernameChange,
  originalUsername = '',
  profileId,
  disabled,
}: ProfileUsernameSectionProps) {
  const originalUrl = originalUsername ? buildPublicProfileUrl(originalUsername) : '';
  const newUrl = username ? buildPublicProfileUrl(username) : '';

  return (
    <div className="space-y-4">
      <h2 className="text-lg">Seu link</h2>

      <ProfileIdentityField
        value={username}
        onChange={onUsernameChange}
        entityId={profileId}
        showHistory={false}
        showCooldown={!!profileId}
        disabled={disabled}
        placeholder="ex: joao_silva"
      />

      <IdentityImpactNotice
        entityType="profile"
        originalValue={originalUsername}
        currentValue={username}
        originalUrl={originalUrl}
        newUrl={newUrl}
      />
    </div>
  );
}
