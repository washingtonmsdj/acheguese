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
        <Loader2 className="h-8 w-8 animate-spin text-teal-400" />
      </div>
    );
  }

  if (isError && groups.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-red-400/30 bg-white/[0.03] px-4 py-16 text-center" role="alert">
        <Users className="mx-auto mb-4 h-16 w-16 text-gray-600" />
        <h3 className="mb-2 text-lg font-semibold text-white">
          Não foi possível carregar os grupos
        </h3>
        <p className="mb-4 text-sm text-gray-400">
          Houve um erro ao buscar os grupos. Tente novamente.
        </p>
        <Button
          onClick={onRetry}
          variant="outline"
          size="sm"
          className="border-teal-400/30 text-teal-400"
        >
          Tentar novamente
        </Button>
      </div>
    );
  }

  if (groups.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.03] px-4 py-16 text-center">
        <Users className="mx-auto mb-4 h-16 w-16 text-gray-600" />
        <h3 className="mb-2 text-lg font-semibold text-white">
          {tab === "meus"
            ? "Voce ainda nao participa de nenhum grupo"
            : "Nenhum grupo encontrado"}
        </h3>
        <p className="mb-4 text-sm text-gray-400">
          {tab === "meus"
            ? "Explore os grupos disponiveis e participe."
            : "Seja o primeiro a criar um grupo."}
        </p>
        {tab === "meus" && (
          <Button
            onClick={() => onTabChange("todos")}
            variant="outline"
            size="sm"
            className="border-teal-400/30 text-teal-400"
          >
            Explorar grupos
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-3">
      {isError ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-400/30 bg-white/[0.03] px-3 py-2" role="alert">
          <p className="text-sm text-gray-300">Erro ao atualizar os grupos.</p>
          <Button onClick={onRetry} variant="outline" size="sm" className="border-teal-400/30 text-teal-400">
            Tentar novamente
          </Button>
        </div>
      ) : null}
      <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {groups.map((group, index) => (
          <GrupoCard
            key={group.id}
            group={group}
            variant="grid"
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
