/**
 * PROFILE MEMBERS MANAGER - FASE 6
 * Componente para gerenciar membros de perfis business/professional
 *
 * Owner canônico da gestão de pessoas e acessos de perfis delegáveis.
 */

import { useRef, useState } from 'react';
import { useProfileMembers } from '../hooks/useProfileMembers';
import { useAuth } from '@/core/auth/hooks/useAuth';
import { MultiProfileService } from '../services/multi-profile';
import type { ProfileRole } from '../services/multi-profile/types';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { Label } from '@/shared/components/ui/label';
import { useConfirmActionDialog } from '@/shared/hooks/useConfirmActionDialog';
import { useToast } from '@/shared/hooks/use-toast';
import { Trash2, Plus, Shield, User, Crown, Loader2 } from 'lucide-react';
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";
import {
  formatProfileMemberJoinedAt,
  getProfileMemberDisplayName,
  getProfileMemberEmail,
  getProfileMemberRoleLabel,
  isKnownProfileRole,
} from './profileMemberPresentation';

interface ProfileMembersManagerProps {
  profileId: string;
  profileType: 'business' | 'professional';
}

type EditableProfileRole = Exclude<ProfileRole, 'owner'>;


export function ProfileMembersManager({ profileId, profileType }: ProfileMembersManagerProps) {
  const { toast } = useToast();
  const { user } = useAuth();
  const { confirm, ConfirmDialog } = useConfirmActionDialog();
  const { members, loading, error, inviteMemberByEmail, removeMember, updateRole, refetch } = useProfileMembers(profileId);
  // Membership inativa não concede gestão (mesma invariante de
  // ProfileMembersService.getActiveRole). is_active é opcional no contrato:
  // só o `false` provado declara inatividade; ausente não é afirmado inativo.
  const canManageAccess = Boolean(
    user &&
      members.some(
        (member) =>
          member.user_id === user.id &&
          member.role === 'owner' &&
          member.is_active !== false,
      ),
  );
  
  const inviteInFlight = useRef(false);
  const [transferringOwnerId, setTransferringOwnerId] = useState<string | null>(null);
  // Remover/alterar role/transferir são mutações de acesso serializadas:
  // sem guarda, cliques repetidos abrem confirmações duplicadas e roles
  // concorrentes concluem fora de ordem. O snapshot do perfil impede que
  // uma confirmação aberta na empresa A execute na empresa B após a troca.
  const currentProfileRef = useRef(profileId);
  currentProfileRef.current = profileId;
  const accessMutationInFlight = useRef(false);
  const [pendingAccessUserId, setPendingAccessUserId] = useState<string | null>(null);
  const accessBusy = pendingAccessUserId !== null || transferringOwnerId !== null;
  const profileChangedToast = () =>
    toast({
      title: 'Ação cancelada',
      description: 'O perfil mudou durante a confirmação. Abra a ação novamente neste perfil.',
      variant: 'destructive',
    });
  const defaultInviteRole: EditableProfileRole =
    profileType === 'business' ? 'admin' : 'member';
  // A shell troca de empresa sem remontar esta tela: o formulário de convite
  // (aberto, e-mail, nível e pendência) pertence ao perfil onde nasceu.
  // Perfil diferente do dono do estado = formulário fechado e vazio, nunca
  // convite digitado para uma empresa enviado para outra.
  const [inviteForm, setInviteForm] = useState<{
    profileId: string;
    showAdd: boolean;
    email: string;
    role: EditableProfileRole;
  }>({
    profileId,
    showAdd: false,
    email: '',
    role: defaultInviteRole,
  });
  const [addingProfileId, setAddingProfileId] = useState<string | null>(null);
  const isInviteFormOwner = inviteForm.profileId === profileId;
  const showAdd = isInviteFormOwner && inviteForm.showAdd;
  const addingMember = addingProfileId === profileId;
  const newMember = isInviteFormOwner
    ? { email: inviteForm.email, role: inviteForm.role }
    : { email: '', role: defaultInviteRole };
  const updateInviteForm = (
    patch: Partial<{ showAdd: boolean; email: string; role: EditableProfileRole }>,
  ) => {
    setInviteForm((previous) =>
      previous.profileId === profileId
        ? { ...previous, ...patch }
        : {
            profileId,
            showAdd: false,
            email: '',
            role: defaultInviteRole,
            ...patch,
          },
    );
  };


  const handleInviteMember = async () => {
    if (inviteInFlight.current || addingMember) return;
    if (!newMember.email.trim()) {
      toast({
        title: 'Erro',
        description: 'Digite o email do usuário',
        variant: 'destructive',
      });
      return;
    }

    const ownerProfileId = profileId;
    inviteInFlight.current = true;
    const inviteEmail = newMember.email.trim();
    const inviteRole = newMember.role;
    setAddingProfileId(ownerProfileId);
    try {
      const result = await inviteMemberByEmail(inviteEmail, inviteRole);
      // Conclusão após troca de empresa não age no formulário da atual nem
      // anuncia sucesso/erro no contexto dela.
      if (currentProfileRef.current !== ownerProfileId) return;

      if (!result.success) {
        toast({
          title: 'Erro ao adicionar membro',
          description: getFriendlyErrorMessage(result.error, 'Não foi possível adicionar o membro.'),
          variant: 'destructive',
        });
        return;
      }

      toast({
        title: 'Acesso concedido',
        description: result.data?.message || 'A pessoa foi adicionada com sucesso.',
      });

      setInviteForm((previous) =>
        previous.profileId === ownerProfileId
          ? {
              profileId: ownerProfileId,
              showAdd: false,
              email: '',
              role: defaultInviteRole,
            }
          : previous,
      );
    } catch (error: unknown) {
      if (currentProfileRef.current !== ownerProfileId) return;
      toast({
        title: 'Erro ao adicionar membro',
        description: getFriendlyErrorMessage(error, 'Tente novamente.'),
        variant: 'destructive',
      });
    } finally {
      inviteInFlight.current = false;
      setAddingProfileId((previous) =>
        previous === ownerProfileId ? null : previous,
      );
    }
  };

  const handleRemove = async (userId: string) => {
    if (accessMutationInFlight.current) return;
    const ownerProfileId = profileId;
    accessMutationInFlight.current = true;
    setPendingAccessUserId(userId);
    try {
      const confirmed = await confirm({
        title: 'Remover membro',
        description: 'Este usuario perdera acesso a este perfil.',
        confirmLabel: 'Remover',
        variant: 'destructive',
      });
      if (!confirmed) return;
      if (currentProfileRef.current !== ownerProfileId) {
        profileChangedToast();
        return;
      }

      const result = await removeMember(userId);
      if (currentProfileRef.current !== ownerProfileId) return;

      if (result.success) {
        toast({
          title: 'Membro removido',
          description: 'O membro foi removido com sucesso.',
        });
      } else {
        toast({
          title: 'Erro ao remover',
          description: getFriendlyErrorMessage(result.error, 'Não foi possível remover o membro.'),
          variant: 'destructive',
        });
      }
    } catch (error: unknown) {
      if (currentProfileRef.current === ownerProfileId) {
        toast({
          title: 'Erro ao remover',
          description: getFriendlyErrorMessage(error, 'Não foi possível remover o membro.'),
          variant: 'destructive',
        });
      }
    } finally {
      accessMutationInFlight.current = false;
      setPendingAccessUserId(null);
    }
  };

  const handleUpdateRole = async (
    userId: string,
    newRole: EditableProfileRole,
  ) => {
    if (accessMutationInFlight.current) return;
    const ownerProfileId = profileId;
    accessMutationInFlight.current = true;
    setPendingAccessUserId(userId);
    try {
      const result = await updateRole(userId, newRole);
      if (currentProfileRef.current !== ownerProfileId) return;

      if (result.success) {
        toast({
          title: 'Role atualizada',
          description: 'A role do membro foi atualizada.',
        });
      } else {
        toast({
          title: 'Erro ao atualizar',
          description: getFriendlyErrorMessage(result.error, 'Não foi possível atualizar a role.'),
          variant: 'destructive',
        });
      }
    } catch (error: unknown) {
      if (currentProfileRef.current === ownerProfileId) {
        toast({
          title: 'Erro ao atualizar',
          description: getFriendlyErrorMessage(error, 'Não foi possível atualizar a role.'),
          variant: 'destructive',
        });
      }
    } finally {
      accessMutationInFlight.current = false;
      setPendingAccessUserId(null);
    }
  };

  const handleTransferOwnership = async (
    userId: string,
    memberName: string,
  ) => {
    if (accessMutationInFlight.current) return;
    const ownerProfileId = profileId;
    accessMutationInFlight.current = true;
    setPendingAccessUserId(userId);
    try {
      const confirmed = await confirm({
        title: 'Transferir propriedade',
        description:
          `${memberName} passará a ser o Proprietário deste perfil. Você continuará como Gestor e deixará de controlar pessoas e acessos.`,
        confirmLabel: 'Transferir propriedade',
        variant: 'destructive',
      });
      if (!confirmed) return;
      if (currentProfileRef.current !== ownerProfileId) {
        profileChangedToast();
        return;
      }

      setTransferringOwnerId(userId);
      const result = await MultiProfileService.transferOwnership(profileId, userId);

      if (!result.success) {
        toast({
          title: 'Erro ao transferir propriedade',
          description: getFriendlyErrorMessage(result.error, 'Não foi possível transferir a propriedade.'),
          variant: 'destructive',
        });
        return;
      }

      await refetch();
      toast({
        title: 'Propriedade transferida',
        description:
          'A pessoa agora é Proprietário deste perfil e seu acesso passou a Gestor.',
      });
    } catch (error: unknown) {
      toast({
        title: 'Erro ao transferir propriedade',
        description: getFriendlyErrorMessage(error, 'Tente novamente.'),
        variant: 'destructive',
      });
    } finally {
      accessMutationInFlight.current = false;
      setPendingAccessUserId(null);
      setTransferringOwnerId(null);
    }
  };

  const getRoleIcon = (role: ProfileRole) => {
    switch (role) {
      case 'owner': return <Crown className="w-4 h-4 text-yellow-500" />;
      case 'admin': return <Shield className="w-4 h-4 text-blue-500" />;
      default: return <User className="w-4 h-4 text-gray-500" />;
    }
  };

  if (loading) {
    return <div className="text-center py-4">Carregando membros...</div>;
  }

  if (error) {
    return (
      <div
        role="alert"
        className="space-y-3 rounded-lg border border-destructive/40 bg-destructive/5 p-4"
      >
        <div>
          <p className="font-medium text-destructive">
            Não foi possível carregar pessoas e acessos
          </p>
          <p className="text-sm text-muted-foreground">
            A lista não será tratada como vazia enquanto a leitura estiver indisponível.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void refetch()}
        >
          Tentar novamente
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-lg font-semibold">Pessoas e acesso</h3>
          <p className="text-sm text-muted-foreground">
            Proprietário, gestores e membros deste perfil.
          </p>
        </div>
        {canManageAccess ? (
          <Button onClick={() => updateInviteForm({ showAdd: !showAdd })} size="sm">
            <Plus className="w-4 h-4 mr-2" />
            Adicionar pessoa
          </Button>
        ) : null}
      </div>

      <div className="grid gap-2 rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground sm:grid-cols-3">
        <div><strong className="text-foreground">Proprietario</strong><br />Controle total, pessoas/acesso e transferencia.</div>
        <div><strong className="text-foreground">Gestor</strong><br />Opera o dia a dia, mas nao gerencia acessos.</div>
        <div><strong className="text-foreground">Membro</strong><br />Vinculo limitado; nao administra a Central da empresa hoje.</div>
      </div>

      {!canManageAccess ? (
        <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
          Somente o proprietario pode convidar, remover ou alterar o acesso de outras pessoas.
        </p>
      ) : null}

      {/* Formulário de Adição */}
      {canManageAccess && showAdd && (
        <div className="bg-muted p-4 rounded-lg space-y-4">
          <div>
            <Label htmlFor="email">Email do Usuário</Label>
            <Input
              id="email"
              type="email"
              placeholder="usuario@exemplo.com"
              value={newMember.email}
              onChange={(e) => updateInviteForm({ email: e.target.value })}
              disabled={addingMember}
            />
            <p className="text-xs text-muted-foreground mt-1">
              Digite o email do usuário que deseja adicionar
            </p>
          </div>

          <div>
            <Label htmlFor="role">Nivel de acesso</Label>
            <Select
              value={newMember.role}
              onValueChange={(value) => updateInviteForm({ role: value as EditableProfileRole })}
              disabled={addingMember}
            >
              <SelectTrigger id="role">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {profileType !== 'business' ? (
                  <SelectItem value="member">Membro</SelectItem>
                ) : null}
                <SelectItem value="admin">Gestor</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex gap-2">
            <Button onClick={handleInviteMember} size="sm" disabled={addingMember}>
              {addingMember ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Adicionando...
                </>
              ) : (
                'Adicionar'
              )}
            </Button>
            <Button onClick={() => updateInviteForm({ showAdd: false })} variant="outline" size="sm" disabled={addingMember}>
              Cancelar
            </Button>
          </div>
        </div>
      )}

      {/* Lista de Membros */}
      {members.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground">
          Nenhum membro adicionado ainda
        </div>
      ) : (
        <div className="space-y-2">
          {members.map(member => {
            const knownRole = isKnownProfileRole(member.role);
            const displayName = getProfileMemberDisplayName(member);
            const memberEmail = getProfileMemberEmail(member);
            const joinedAt = formatProfileMemberJoinedAt(member.joined_at);
            return (
            <div
              key={member.id}
              className="flex min-w-0 flex-wrap items-center gap-3 p-3 bg-card rounded-lg border sm:p-4"
            >
              {getRoleIcon(member.role)}
              
              <div className="min-w-0 flex-1 basis-36 break-words [overflow-wrap:anywhere]">
                <p className="font-medium">
                  {displayName}
                </p>
                <p className="text-sm text-muted-foreground">
                  {memberEmail ? <span>{memberEmail} · </span> : null}
                  {joinedAt ? `Entrou em ${joinedAt}` : 'Data de entrada não informada'}
                </p>
              </div>

              {canManageAccess && knownRole && member.role !== 'owner' && member.is_active !== false ? (
                <>
                  <Select
                    disabled={accessBusy}
                    value={member.role}
                    onValueChange={(value) =>
                      handleUpdateRole(member.user_id, value as EditableProfileRole)
                    }
                  >
                    <SelectTrigger className="min-h-11 w-full sm:w-40">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {profileType !== 'business' ? (
                        <SelectItem value="member">Membro</SelectItem>
                      ) : null}
                      <SelectItem value="admin">Gestor</SelectItem>
                    </SelectContent>
                  </Select>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-11 whitespace-normal text-left"
                    disabled={accessBusy}
                    onClick={() =>
                      handleTransferOwnership(
                        member.user_id,
                        displayName,
                      )
                    }
                  >
                    {transferringOwnerId === member.user_id ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Transferindo...
                      </>
                    ) : (
                      'Transferir propriedade'
                    )}
                  </Button>

                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={accessBusy}
                    onClick={() => handleRemove(member.user_id)}
                    aria-label="Remover acesso"
                  >
                    <Trash2 className="w-4 h-4 text-destructive" />
                  </Button>
                </>
              ) : (
                <span className="rounded-md border px-3 py-2 text-center text-sm">
                  {getProfileMemberRoleLabel(member.role)}
                  {member.is_active === false ? ' · Acesso inativo' : null}
                </span>
              )}
            </div>
            );
          })}
        </div>
      )}
      <ConfirmDialog />
    </div>
  );
}
