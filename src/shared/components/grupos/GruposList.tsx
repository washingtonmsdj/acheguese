import React from "react";
import { useNavigate } from "react-router-dom";
import { Users, Loader2 } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { GrupoCard } from "./GrupoCard";

interface GroupLike {
  id: string;
  name: string;
  category: string | null;
  created_at: string;
  members_count: number;
  avatar_url?: string | null;
  description?: string | null;
  is_private: boolean;
  is_member: boolean;
  join_policy?: string | null;
  posting_policy?: string | null;
  member_visibility?: string | null;
  media_policy?: string | null;
  capabilities?: Record<string, boolean> | null;
}

interface GruposListProps {
  groups: GroupLike[];
  isLoading: boolean;
  isError?: boolean;
  onRetry?: () => void;
  tab: "todos" | "meus";
  getGroupHref: (groupId: string) => string;
  onJoin: (e: React.MouseEvent, groupId: string) => void;
  /** Grupos com entrada em voo para o perfil atual. */
  joiningGroupIds?: ReadonlySet<string>;
  onTabChange: (tab: "todos" | "meus") => void;
}

export function GruposList({
  groups,
  isLoading,
  isError,
  onRetry,
  tab,
  getGroupHref,
  onJoin,
  joiningGroupIds,
  onTabChange,
}: GruposListProps) {
  const navigate = useNavigate();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (isError && groups.length === 0) {
    return (
      <div className="px-4 py-12 text-center" role="alert">
        <h3 className="mb-2 text-lg font-semibold text-foreground">
          Não foi possível carregar os grupos
        </h3>
        <p className="mb-4 text-sm text-muted-foreground">
          Isso não quer dizer que não há grupos no bairro.
        </p>
        <Button
          onClick={onRetry}
          variant="outline"
          className="min-h-11 rounded-full px-6 font-semibold"
        >
          Tentar novamente
        </Button>
      </div>
    );
  }

  if (groups.length === 0) {
    return (
      <div className="px-4 py-12 text-center">
        <Users
          className="mx-auto mb-3 h-10 w-10 text-muted-foreground"
          aria-hidden="true"
        />
        <h3 className="mb-2 text-lg font-semibold text-foreground">
          {tab === "meus"
            ? "Você ainda não participa de nenhum grupo"
            : "Nenhum grupo encontrado"}
        </h3>
        <p className="mb-4 text-base text-muted-foreground">
          {tab === "meus"
            ? "Explore os grupos disponíveis e participe."
            : "Seja o primeiro a criar um grupo."}
        </p>
        {tab === "meus" && (
          <Button
            onClick={() => onTabChange("todos")}
            variant="outline"
            className="h-11 rounded-xl px-5"
          >
            Explorar grupos
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="min-w-0">
      {isError ? (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-destructive/10 px-4 py-2" role="alert">
          <p className="text-destructive">Não foi possível atualizar os grupos.</p>
          <Button onClick={onRetry} variant="outline" className="min-h-11 rounded-full">
            Tentar novamente
          </Button>
        </div>
      ) : null}
      <div className="divide-y divide-border border-t border-border">
        {groups.map((group, index) => (
          <GrupoCard
            key={group.id}
            group={group}
            variant="row"
            index={index}
            onClick={() => navigate(getGroupHref(group.id))}
            onJoin={onJoin}
            joinPending={joiningGroupIds?.has(group.id) ?? false}
          />
        ))}
      </div>
    </div>
  );
}
