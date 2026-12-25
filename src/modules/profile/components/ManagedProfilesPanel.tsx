import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Briefcase,
  Building2,
  Car,
  CheckCircle2,
  ChevronRight,
  MessageCircle,
  Search,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";

import { useMultiProfileContext } from "@/core/profiles/contexts/multi-profile-runtime-context";
import type {
  Profile,
  ProfileType,
} from "@/core/profiles/services/multi-profile/types";
import {
  buildProfileEditUrl,
  buildPublicProfileUrl,
} from "@/core/profiles/utils/publicProfileUrl";
import { getProfileTypeLabel } from "@/core/profiles/utils/profileDomainRules";
import {
  isEffectivelyPublicProfile,
  resolveSafeProfileAvatarUrl,
} from "@/core/profiles/utils/profileVisibility";
import { centralRoutes } from "@/core/routing/config/centralRoutes";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/shared/components/ui/avatar";
import { Button } from "@/shared/components/ui/button";
import { cn } from "@/shared/utils/cn";
import { matchesManagedProfileSearch } from "./ManagedProfilesPanel.search";

type ProfileFilter =
  | "all"
  | "personal"
  | "business"
  | "professional"
  | "driver"
  | "communication_channel";

const FILTERS: ReadonlyArray<{ value: ProfileFilter; label: string }> = [
  { value: "all", label: "Todos" },
  { value: "personal", label: "Pessoal" },
  { value: "business", label: "Negócios" },
  { value: "professional", label: "Profissionais" },
  { value: "driver", label: "Mobilidade" },
  { value: "communication_channel", label: "Comunicação" },
];

/** A busca só ajuda quem tem muitos perfis. */
const SEARCH_FROM = 4;

function getInitials(name?: string | null): string {
  if (!name) return "U";
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function ProfileTypeIcon({ type }: { type: ProfileType }) {
  const Icon =
    type === "business"
      ? Building2
      : type === "professional"
        ? Briefcase
        : type === "driver"
          ? Car
          : type === "communication_channel"
            ? MessageCircle
            : UserRound;

  return <Icon className="h-4 w-4" aria-hidden="true" />;
}

function ManagedProfileCard({
  profile,
  active,
  switching,
  onSwitch,
}: {
  profile: Profile;
  active: boolean;
  switching: boolean;
  onSwitch: () => Promise<void>;
}) {
  const navigate = useNavigate();
  const handle = profile.handle?.trim();
  const effectivelyPublic = isEffectivelyPublicProfile(profile.is_public);
  const canOpenPublicProfile =
    profile.profile_type === "personal" && effectivelyPublic && Boolean(handle);
  const territory = [profile.neighborhood, profile.city]
    .filter(Boolean)
    .join(", ");
  const summary = profile.short_bio || profile.bio;
  const displayName = profile.display_name || "Perfil sem nome";

  return (
    <article className="acc-section flex items-start gap-3" aria-busy={switching || undefined}>
      <Avatar className="h-12 w-12 shrink-0">
        <AvatarImage src={resolveSafeProfileAvatarUrl(profile.avatar_url)} alt="" />
        <AvatarFallback className="bg-accent font-semibold text-accent-foreground">
          {getInitials(profile.display_name)}
        </AvatarFallback>
      </Avatar>

      <div className="min-w-0 flex-1">
        <h3 className="flex items-center gap-1.5">
          <span className="truncate">{displayName}</span>
          {profile.verified ? (
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-territory-brand"
              aria-label="Perfil verificado"
            />
          ) : null}
        </h3>
        <p className="flex items-center gap-1.5 text-sm text-territory-muted-strong">
          <ProfileTypeIcon type={profile.profile_type} />
          {getProfileTypeLabel(profile)}
          {profile.is_public === false ? <span>(privado)</span> : null}
          {active ? (
            <span className="ml-1 rounded-full bg-accent px-2.5 py-0.5 font-semibold text-accent-foreground">
              Em uso
            </span>
          ) : null}
        </p>
        {handle ? (
          <p className="truncate text-sm text-territory-muted">@{handle}</p>
        ) : null}
        {territory ? (
          <p className="truncate text-sm text-territory-muted">{territory}</p>
        ) : null}
        {summary ? (
          <p className="mt-1 line-clamp-2 text-sm text-territory-muted-strong">{summary}</p>
        ) : null}

        <div className="flex flex-wrap gap-x-5 font-semibold text-territory-brand">
          {!active ? (
            <button
              type="button"
              onClick={() => void onSwitch()}
              disabled={switching}
              aria-label={`Usar ${displayName} como perfil ativo`}
            >
              {switching ? "Trocando…" : "Usar este"}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => navigate(buildProfileEditUrl(profile.id))}
            disabled={switching}
            aria-label={`Editar ${displayName}`}
          >
            Editar
          </button>
          {canOpenPublicProfile ? (
            <button
              type="button"
              onClick={() => navigate(buildPublicProfileUrl(handle!))}
              disabled={switching}
              aria-label={`Ver perfil público de ${displayName}`}
            >
              Ver perfil
            </button>
          ) : null}
        </div>
      </div>
    </article>
  );
}

export function ManagedProfilesPanel() {
  const navigate = useNavigate();
  const { activeProfile, allProfiles, loading, error, refetch, switchProfile } =
    useMultiProfileContext();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<ProfileFilter>("all");
  const [switchingProfileId, setSwitchingProfileId] = useState<string | null>(null);

  const filteredProfiles = useMemo(
    () =>
      allProfiles.filter(
        (profile) =>
          (filter === "all" || profile.profile_type === filter) &&
          matchesManagedProfileSearch(profile, search),
      ),
    [allProfiles, filter, search],
  );

  const handleSwitch = async (profile: Profile) => {
    if (switchingProfileId || profile.id === activeProfile?.id) return;

    setSwitchingProfileId(profile.id);
    try {
      const changed = await switchProfile(profile.id);
      if (changed) {
        toast.success(`Perfil ativo: ${profile.display_name || "Perfil"}`);
        return;
      }
      toast.error("Não foi possível trocar o perfil ativo agora.");
    } catch {
      toast.error("Não foi possível trocar o perfil ativo agora.");
    } finally {
      setSwitchingProfileId(null);
    }
  };

  const clearFilters = () => {
    setSearch("");
    setFilter("all");
  };

  return (
    <section aria-label="Seus perfis">
      {allProfiles.length > SEARCH_FROM ? (
        <div className="pb-4">
          <label className="relative block">
            <span className="sr-only">Buscar perfil pelo nome, usuário ou território</span>
            <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-territory-muted" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar perfil"
              autoComplete="off"
              className="h-12 w-full rounded-full bg-territory-raised pl-12 pr-4"
            />
          </label>
          <div
            className="mt-3 flex gap-2 overflow-x-auto scrollbar-hide"
            role="group"
            aria-label="Filtrar perfis por tipo"
          >
            {FILTERS.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={filter === option.value}
                onClick={() => setFilter(option.value)}
                className="shrink-0 rounded-full border border-territory-border px-4 font-medium text-territory-muted-strong aria-pressed:border-transparent aria-pressed:bg-accent aria-pressed:text-accent-foreground"
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div aria-live="polite" aria-busy={loading || switchingProfileId !== null || undefined}>
        {error ? (
          <div role="alert" className="py-6">
            <p className="font-semibold">Não foi possível carregar seus perfis.</p>
            <p className="mt-1 text-territory-muted-strong">
              {allProfiles.length > 0
                ? "A última lista carregada continua abaixo."
                : "Isso não significa que você não tenha perfis."}
            </p>
            <button
              type="button"
              onClick={() => void refetch()}
              disabled={loading}
              className="mt-2 font-semibold text-territory-brand disabled:opacity-60"
            >
              Tentar novamente
            </button>
          </div>
        ) : null}
        {filteredProfiles.map((profile) => (
          <ManagedProfileCard
            key={profile.id}
            profile={profile}
            active={profile.id === activeProfile?.id}
            switching={profile.id === switchingProfileId}
            onSwitch={() => handleSwitch(profile)}
          />
        ))}
        {loading && allProfiles.length === 0 ? (
          <p className="py-10 text-center">Carregando seus perfis…</p>
        ) : null}
        {!loading &&
        filteredProfiles.length === 0 &&
        (allProfiles.length > 0 || !error) ? (
          <div className="py-10 text-center">
            <p className="font-semibold">Nenhum perfil encontrado</p>
            {search || filter !== "all" ? (
              <button
                type="button"
                onClick={clearFilters}
                className="px-3 font-semibold text-territory-brand"
              >
                Limpar filtros
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="acc-section">
        <Link
          to={centralRoutes.empresas.create}
          className="flex min-h-14 items-center gap-3"
        >
          <Building2 className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">Cadastrar uma empresa</span>
            <span className="block text-sm text-territory-muted">
              Ela ganha um perfil próprio na sua conta.
            </span>
          </span>
          <ChevronRight className="h-5 w-5 shrink-0 text-territory-muted" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
