import { useRef, useState } from "react";
import { Crown } from "lucide-react";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/shared/components/ui/avatar";
import { USER_ROLE } from "@/shared/types/constants";
import { getInitials } from "./GrupoDetailShared";
import type { GroupMemberItem } from "./GrupoDetailShared";

const ROLE_LABELS: ReadonlyMap<string, string> = new Map([
  ["admin", "Admin"],
  ["moderator", "Moderador"],
]);

export function GrupoDetailMembersPanel({
  members,
  totalMembersCount,
  canManageRoles,
  canViewMembers,
  currentProfileId,
  onRoleChange,
  hasMoreMembers,
  loadingMoreMembers,
  onLoadMoreMembers,
}: {
  members: GroupMemberItem[];
  // Total real do grupo; a lista é uma página (teto 50) — onda 314B.
  totalMembersCount?: number;
  canManageRoles: boolean;
  canViewMembers: boolean;
  currentProfileId?: string;
  onRoleChange: (
    memberProfileId: string,
    role: "admin" | "moderator" | "member",
  ) => Promise<void>;
  hasMoreMembers: boolean;
  loadingMoreMembers: boolean;
  onLoadMoreMembers: () => void;
}) {
  // Single-flight por membro: uma segunda mudança enquanto a escrita está
  // em voo dispararia mutação concorrente para o mesmo membro e a ordem de
  // conclusão poderia inverter a última escolha do moderador. O erro já é
  // reportado pelo chamador/hook; aqui só liberamos o select.
  const [pendingMemberIds, setPendingMemberIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const pendingRef = useRef<Set<string>>(new Set());

  const handleRoleChange = async (
    memberProfileId: string,
    role: "admin" | "moderator" | "member",
  ) => {
    if (pendingRef.current.has(memberProfileId)) return;
    pendingRef.current.add(memberProfileId);
    setPendingMemberIds(new Set(pendingRef.current));
    try {
      await onRoleChange(memberProfileId, role);
    } catch {
      // Falha já exibida pelo chamador; sem rejeição solta nem sucesso falso.
    } finally {
      pendingRef.current.delete(memberProfileId);
      setPendingMemberIds(new Set(pendingRef.current));
    }
  };
  if (!canViewMembers) {
    return (
      <div className="space-y-2 px-4 py-4 text-foreground">
        <p className="py-8 text-center text-sm text-muted-foreground">
          A lista de membros é visível apenas para membros deste grupo.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2 px-4 py-4 text-foreground">
      <h3 className="mb-1 text-lg font-medium text-foreground">
        {Math.max(totalMembersCount ?? 0, members.length) === 1
          ? "1 pessoa"
          : `${Math.max(totalMembersCount ?? 0, members.length)} pessoas`}
      </h3>
      {members.map((member) => (
        <div
          key={member.member_profile_id}
          className="flex items-center gap-2.5 rounded-lg py-2"
        >
          <Avatar className="h-9 w-9">
            <AvatarImage src={member.profile?.avatar_url || ""} />
            <AvatarFallback className="bg-primary/10 text-sm text-primary">
              {getInitials(member.profile?.name)}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-medium leading-5 text-foreground">
              {member.profile?.name || "Usuário"}
            </p>
            <p className="text-sm text-muted-foreground">
              {ROLE_LABELS.get(member.role ?? "") ?? "Membro"}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {member.role === USER_ROLE.ADMIN ? (
              <Crown
                className="h-4 w-4 shrink-0 text-warning"
                aria-label="Administrador do grupo"
              />
            ) : null}
            {canManageRoles && member.member_profile_id !== currentProfileId ? (
              <select
                value={member.role || "member"}
                disabled={pendingMemberIds.has(member.member_profile_id)}
                onChange={(event) =>
                  void handleRoleChange(
                    member.member_profile_id,
                    event.target.value as "admin" | "moderator" | "member",
                  )
                }
                className="h-11 w-[7.5rem] rounded-full border border-input bg-background px-2 py-1 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={`Alterar função de ${member.profile?.name || "membro"}`}
              >
                <option value="member">Membro</option>
                <option value="moderator">Moderador</option>
                <option value="admin">Admin</option>
              </select>
            ) : null}
          </div>
        </div>
      ))}
      {members.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">
          Nenhum membro ainda
        </p>
      ) : null}
      {hasMoreMembers ? (
        <div className="space-y-2 py-3 text-center">
          <p className="text-xs text-muted-foreground">
            Mostrando os {members.length} membros mais antigos. Há mais
            membros neste grupo.
          </p>
          <button
            type="button"
            onClick={onLoadMoreMembers}
            disabled={loadingMoreMembers}
            className="rounded-lg border border-input bg-background px-3 py-1.5 text-xs font-medium text-foreground outline-none transition-colors hover:bg-muted disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-ring"
          >
            {loadingMoreMembers ? "Carregando…" : "Carregar mais membros"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
