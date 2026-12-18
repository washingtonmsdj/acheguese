import { useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "@/core/auth/hooks/useAuth";
import { useAppUrls } from "@/core/routing/hooks"; // SSOT URLs
import { useSessionContext } from "@/core/session";
import { CommunityPortalGate, useCommunityAccess } from "@/core/community-experience/access";
import { useGroupDetail } from "@/core/community-groups/hooks/useGroups";
import { useJoinGroup, useLeaveGroup, useUpdateGroupMemberRole } from "@/core/community-groups/hooks/useGroupQueries";
import { useTerritorialContext } from "@/core/routing/components/TerritorialLayout";
import { Button } from "@/shared/components/ui/button";
import { ArrowLeft, Copy, Info, Loader2, Lock, MessageCircle, UserMinus, UserPlus, Users } from "lucide-react";
import { GrupoDetailChat } from "./GrupoDetailChat";
import { GrupoDetailInfoPanel } from "./GrupoDetailInfoPanel";
import { GrupoDetailMembersPanel } from "./GrupoDetailMembersPanel";
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";
import { shareGroupLink } from "./groupShareLink";
import { resolveGroupJoinAction } from "@/shared/utils/groupJoinPolicy";
import { resolveGroupMembersTotal } from "./GrupoDetailShared";
import { resolveGroupMemberVisibility } from "@/shared/utils/groupMemberVisibility";

export default function GrupoDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const appUrls = useAppUrls(); // SSOT URLs
  const territorialContext = useTerritorialContext();
  const { activeProfile } = useSessionContext();
  const { user } = useAuth();
  const communityAccess = useCommunityAccess({
    resolved: territorialContext.resolved,
    activeMemberIds: territorialContext.activeMemberIds,
  });
  const {
    group,
    members,
    hasMoreMembers,
    loadingMoreMembers,
    loadMoreMembers,
    isMember,
    userRole,
    loading,
    error,
    isStale,
    refetch,
  } = useGroupDetail(id);
  // Total é o contador do grupo (página carregada tem teto de 50 e é só
  // piso) — cabeçalho e aba não afirmam o tamanho da página como total.
  const totalMembersCount = resolveGroupMembersTotal(
    group?.members_count,
    members.length,
  );
  const joinGroupMutation = useJoinGroup();
  const leaveGroupMutation = useLeaveGroup();
  const updateRoleMutation = useUpdateGroupMemberRole();
  const [activeTab, setActiveTab] = useState<"chat" | "membros" | "info">(
    "chat",
  );
  // Entrar/sair single-flight por grupo+perfil: duplo clique não dispara
  // segunda mutação concorrente; trocar de grupo/perfil não fica travado
  // pela ação em voo do contexto anterior.
  const membershipInFlightRef = useRef<Set<string>>(new Set());
  const [membershipPendingKeys, setMembershipPendingKeys] = useState<string[]>(
    [],
  );
  const membershipKey = `${id ?? ""}:${activeProfile?.id ?? user?.id ?? ""}`;
  const membershipPending = membershipPendingKeys.includes(membershipKey);
  const joinAction = resolveGroupJoinAction(group?.join_policy);
  const canModerate =
    communityAccess.can.moderate && ["admin", "moderator"].includes(userRole || "");
  const canPost =
    communityAccess.can.send_message &&
    isMember &&
    (group?.posting_policy === "members" ||
      (group?.posting_policy === "moderators" && ["admin", "moderator"].includes(userRole || "")) ||
      (group?.posting_policy === "admins" && userRole === "admin"));
  const memberVisibility = resolveGroupMemberVisibility(
    group?.member_visibility,
    isMember,
  );
  const capabilities = {
    text: true,
    images: group?.media_policy !== "text_only" && group?.capabilities?.images !== false,
    audio: group?.capabilities?.audio !== false,
    polls: group?.capabilities?.polls !== false,
    chat: group?.capabilities?.chat !== false,
    reactions: group?.capabilities?.reactions !== false,
    reports: group?.capabilities?.reports !== false,
    share_link: group?.capabilities?.share_link !== false,
  };

  const handleCopyShareLink = () => {
    const shareUrl = `${window.location.origin}${appUrls.community.groupDetail(id || "")}`;
    void shareGroupLink({
      shareUrl,
      groupName: group?.name,
      canShareLink: capabilities.share_link,
    });
  };

  const runMembershipAction = async (
    action: () => Promise<unknown>,
    successMessage: string,
    errorFallback: string,
  ) => {
    if (!id || membershipInFlightRef.current.has(membershipKey)) return;
    membershipInFlightRef.current.add(membershipKey);
    setMembershipPendingKeys((keys) => [...keys, membershipKey]);
    try {
      await action();
      toast.success(successMessage);
      refetch();
    } catch (err: unknown) {
      toast.error(getFriendlyErrorMessage(err, errorFallback));
    } finally {
      membershipInFlightRef.current.delete(membershipKey);
      setMembershipPendingKeys((keys) =>
        keys.filter((key) => key !== membershipKey),
      );
    }
  };

  const handleJoin = async () => {
    if (!communityAccess.can.join_group) {
      toast.info("Entrar em grupos exige participação ativa nesta comunidade.");
      return;
    }

    if (!user) {
      toast.error("Faça login primeiro");
      return;
    }
    if (!joinAction.canJoinDirectly) {
      toast.info(joinAction.blockedMessage);
      return;
    }
    await runMembershipAction(
      () => joinGroupMutation.mutateAsync(id!),
      "Você entrou no grupo!",
      "Erro ao entrar no grupo. Tente novamente.",
    );
  };

  const handleLeave = async () => {
    await runMembershipAction(
      () => leaveGroupMutation.mutateAsync(id!),
      "Você saiu do grupo",
      "Erro ao sair do grupo. Tente novamente.",
    );
  };

  const handleRoleChange = async (
    memberProfileId: string,
    role: "admin" | "moderator" | "member",
  ) => {
    if (!id) return;
    if (!canModerate) {
      toast.info("Apenas moderadores do grupo podem alterar funções.");
      return;
    }

    try {
      await updateRoleMutation.mutateAsync({ groupId: id, memberProfileId, role });
    } catch (err: unknown) {
      // Onda 290B: sem sucesso falso — falha vira toast de erro, sem
      // "Função atualizada" e sem refetch que mascararia o estado.
      toast.error(getFriendlyErrorMessage(err, "Erro ao alterar função. Tente novamente."));
      return;
    }
    toast.success("Função atualizada");
    refetch();
  };

  // Refetch com grupo já na tela não desmonta a página (chat incluso):
  // spinner só sem grupo; com grupo, falha vira banner stale abaixo.
  if ((communityAccess.isLoading || loading) && !group) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-territory-canvas text-territory-ink">
        <Loader2 className="h-8 w-8 animate-spin text-territory-brand motion-reduce:animate-none" aria-label="Carregando grupo" />
      </div>
    );
  }

  if (!communityAccess.can.join_group) {
    return (
      <div className="min-h-screen bg-territory-canvas text-territory-ink">
        <CommunityPortalGate
          resolved={territorialContext.resolved}
          activeMemberIds={territorialContext.activeMemberIds}
          action="join_group"
        />
      </div>
    );
  }

  if (!group && error) {
    // Onda 290B: falha de leitura != grupo inexistente.
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-territory-canvas px-6 text-center text-territory-ink">
        <Users className="h-16 w-16 text-territory-muted" aria-hidden="true" />
        <div role="alert" className="flex flex-col items-center gap-2">
          <h2 className="text-lg font-semibold text-territory-ink">
            Não foi possível carregar o grupo
          </h2>
          <p className="text-sm text-territory-muted">
            {getFriendlyErrorMessage(error, "Verifique sua conexão e tente novamente.")}
          </p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => refetch()} className="bg-territory-brand text-[hsl(var(--territory-on-image))] hover:bg-territory-brand-strong">
            Tentar novamente
          </Button>
          <Button
            onClick={() => navigate(appUrls.community.groups)}
            variant="outline"
            className="border-territory-brand/35 text-territory-brand hover:bg-territory-raised"
          >
            Ver todos os grupos
          </Button>
        </div>
      </div>
    );
  }

  if (!group) {
    // Onda 318B: falha de leitura não afirma "grupo não encontrado".
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-territory-canvas px-6 text-center text-territory-ink">
        <Users className="h-16 w-16 text-territory-muted" aria-hidden="true" />
        <h2 className="text-lg font-semibold text-territory-ink">
          {error ? "Não foi possível carregar o grupo" : "Grupo não encontrado"}
        </h2>
        {error && (
          <Button
            onClick={() => refetch()}
            variant="outline"
            className="border-territory-brand/35 text-territory-brand hover:bg-territory-raised"
          >
            Tentar novamente
          </Button>
        )}
        <Button
          onClick={() => navigate(appUrls.community.groups)} // SSOT
          variant="outline"
          className="border-territory-brand/35 text-territory-brand hover:bg-territory-raised"
        >
          Ver todos os grupos
        </Button>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col overflow-x-hidden bg-territory-canvas pb-[env(safe-area-inset-bottom)] text-territory-ink">
      <div className="sticky top-0 z-50 border-b border-territory-border bg-territory-surface/95 backdrop-blur-lg">
        <div className="mx-auto flex h-14 min-w-0 max-w-3xl items-center gap-2 px-2.5 sm:gap-3 sm:px-4">
          <button
            type="button"
            onClick={() => navigate(appUrls.community.groups)} // SSOT
            className="rounded-lg p-1 text-territory-muted transition-colors hover:bg-territory-raised hover:text-territory-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-territory-focus"
            aria-label="Voltar para grupos"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-sm font-bold text-territory-ink">
                {group.name}
              </h1>
              {group.is_private && (
                <Lock className="h-3 w-3 flex-shrink-0 text-territory-warning" aria-label="Grupo privado" />
              )}
            </div>
            {memberVisibility.canViewCount ? (
              <p className="text-[10px] text-territory-muted">
                {totalMembersCount} membros
              </p>
            ) : null}
          </div>

          {isMember ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={handleLeave}
              disabled={membershipPending || !joinAction.canJoinDirectly}
              aria-busy={membershipPending}
              title={joinAction.blockedMessage ?? undefined}
              className="px-2 text-[11px] text-destructive hover:bg-destructive/10 hover:text-destructive sm:px-3 sm:text-xs"
            >
              <UserMinus className="mr-1 h-3.5 w-3.5" aria-hidden="true" /> Sair
            </Button>
          ) : (
            <Button
              size="sm"
              onClick={handleJoin}
              disabled={membershipPending}
              aria-busy={membershipPending}
              className="gap-1 bg-territory-brand px-2 text-[11px] text-[hsl(var(--territory-on-image))] hover:bg-territory-brand-strong sm:px-3 sm:text-xs"
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />{" "}
              {joinAction.canJoinDirectly
                ? "Entrar"
                : joinAction.buttonLabel}
            </Button>
          )}

          <Button
            size="sm"
            variant="ghost"
            onClick={handleCopyShareLink}
            className="hidden text-territory-muted hover:bg-territory-raised hover:text-territory-ink sm:inline-flex"
            aria-label="Compartilhar grupo"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>

        <div className="mx-auto grid max-w-3xl grid-cols-3 border-t border-territory-border/70">
          {(
            [
              { key: "chat", label: "Chat", icon: MessageCircle },
              {
                key: "membros",
                label: memberVisibility.canViewCount
                  ? `Membros (${totalMembersCount})`
                  : "Membros",
                icon: Users,
              },
              { key: "info", label: "Info", icon: Info },
            ] as const
          ).map((t) => (
            <button
              type="button"
              key={t.key}
              onClick={() => setActiveTab(t.key)}
              className={`flex min-w-0 items-center justify-center gap-1 border-b-2 px-0.5 py-3 text-[10px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-territory-focus sm:text-xs ${
                activeTab === t.key
                  ? "border-territory-brand text-territory-brand"
                  : "border-transparent text-territory-muted hover:bg-territory-raised hover:text-territory-ink"
              }`}
            >
              <t.icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="truncate">{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {isStale && error && (
        <div role="alert" className="flex items-center justify-between gap-2 border-b border-territory-border bg-territory-raised px-4 py-2 text-xs text-territory-ink">
          <span>Não foi possível atualizar — exibindo dados anteriores, que podem estar desatualizados.</span>
          <Button size="sm" variant="outline" onClick={() => refetch()} className="shrink-0 border-territory-brand/35 text-territory-brand hover:bg-territory-canvas">
            Tentar novamente
          </Button>
        </div>
      )}

      <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col overflow-hidden">
        {activeTab === "chat" && (
          <div className="min-h-0 flex-1">
            <GrupoDetailChat
              groupId={id!}
              isMember={isMember}
              canPost={!!canPost}
              canModerate={canModerate}
              canReact={capabilities.reactions}
              canReport={capabilities.reports}
            />
          </div>
        )}
        {activeTab === "membros" && (
          <GrupoDetailMembersPanel
            members={members}
            totalMembersCount={totalMembersCount}
            canManageRoles={canModerate}
            canViewMembers={memberVisibility.canViewList}
            currentProfileId={activeProfile?.id}
            onRoleChange={handleRoleChange}
            hasMoreMembers={hasMoreMembers}
            loadingMoreMembers={loadingMoreMembers}
            onLoadMoreMembers={() => void loadMoreMembers()}
          />
        )}
        {activeTab === "info" && (
          <GrupoDetailInfoPanel
            groupId={id}
            viewerProfileId={activeProfile?.id}
            group={group}
            membersCount={totalMembersCount}
            canModerate={canModerate}
            onCopyShareLink={handleCopyShareLink}
          />
        )}
      </div>
    </div>
  );
}
