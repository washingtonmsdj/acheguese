import { useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  Bell,
  Camera,
  CheckCircle2,
  Globe2,
  MapPin,
  Pencil,
  Users,
} from "lucide-react";

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/shared/components/ui/avatar";
import { Button } from "@/shared/components/ui/button";
import {
  buildProfileEditUrl,
  buildPublicProfileUrl,
} from "@/core/profiles/utils/publicProfileUrl";
import { getProfileTypeLabel } from "@/core/profiles/utils/profileDomainRules";
import { resolveSafeProfileAvatarUrl } from "@/core/profiles/utils/profileVisibility";
import { ProfileCompletenessWidget } from "@/modules/profile/components/ProfileCompletenessWidget";
import type { ProfileCompletenessRecord } from "@/modules/profile/hooks/useProfileCompleteness";

import type {
  MultiProfileRecord,
  Profile as RuntimeProfile,
} from "@/core/profiles/services/multi-profile/types";
import type {
  AccountSnapshot,
  Context,
  Identity,
} from "@/modules/profile/types/account";

interface ProfileHeaderCompactProps {
  // Único perfil exibido (pessoal no hub). Sem fallback para o perfil
  // ativo da sessão: nome/foto/handle de outro perfil nunca vazam aqui.
  displayedProfile: MultiProfileRecord | RuntimeProfile | null;
  allProfiles?: readonly (MultiProfileRecord | RuntimeProfile)[];
  userEmail: string;
  accountSnapshot: AccountSnapshot;
  identity: Identity | null;
  context: Context | null;
  notifications: {
    unread: number;
    highPriority: number;
    urgentPriority: number;
  };
  isVerified: boolean;
  canOpenPublicProfile: boolean;
  handle: string;
  territoryLabel?: string;
  reputation?: {
    score: number;
    level: number;
    rank?: string;
  };
  onAvatarChange: (
    event: React.ChangeEvent<HTMLInputElement>,
    profileId: string | null,
  ) => void;
  onNavigate?: (path: string) => void;
}

function getInitials(name?: string | null): string {
  if (!name) return "U";
  return name
    .split(" ")
    .map((part) => part.at(0))
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function ProfileHeaderCompact(props: ProfileHeaderCompactProps) {
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const displayedProfile = props.displayedProfile;
  const displayName = displayedProfile?.display_name || "Minha conta";
  const avatarUrl = resolveSafeProfileAvatarUrl(displayedProfile?.avatar_url);
  const editorProfileId = displayedProfile?.id;
  const profileCount = props.allProfiles?.length ?? (displayedProfile ? 1 : 0);
  const completenessProfile: ProfileCompletenessRecord | null = displayedProfile
    ? {
        id: displayedProfile.id,
        display_name: displayedProfile.display_name,
        avatar_url: displayedProfile.avatar_url,
        bio: displayedProfile.bio,
        location_id: displayedProfile.location_id ?? null,
        location: displayedProfile.location,
        contact_email: displayedProfile.contact_email,
        phone: displayedProfile.phone,
        website: displayedProfile.website,
        is_public: displayedProfile.is_public,
      }
    : null;

  const openEditor = () => {
    if (!editorProfileId) return;
    const path = buildProfileEditUrl(editorProfileId);
    if (props.onNavigate) {
      props.onNavigate(path);
      return;
    }
    navigate(path);
  };

  return (
    <section
      className="rounded-xl border border-territory-border bg-territory-surface p-3 sm:rounded-2xl sm:p-5"
      data-account-identity
    >
      <div className="flex items-center gap-3 sm:gap-4">
        <div className="relative shrink-0">
          <Avatar className="h-14 w-14 border border-territory-border bg-territory-raised sm:h-20 sm:w-20">
            <AvatarImage src={avatarUrl} alt="" />
            <AvatarFallback className="bg-territory-raised text-base font-semibold text-territory-ink sm:text-xl">
              {getInitials(displayName)}
            </AvatarFallback>
          </Avatar>
          {editorProfileId ? (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="absolute -bottom-1 -right-1 hidden h-8 w-8 items-center justify-center rounded-full border-2 border-territory-surface bg-territory-brand text-white transition-colors hover:bg-territory-brand-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-territory-brand sm:flex"
              aria-label="Alterar foto de perfil"
            >
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : null}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(event) => {
              // Alvo = perfil exibido aqui (pessoal no hub), nunca o
              // perfil ativo da sessão.
              props.onAvatarChange(event, editorProfileId ?? null);
              // Permite escolher o mesmo arquivo de novo após erro/sucesso.
              event.target.value = "";
            }}
            aria-label="Upload de foto de perfil"
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h2 className="min-w-0 truncate font-heading text-[1.1rem] font-bold tracking-[-0.025em] text-territory-ink sm:text-2xl">
              {displayName}
            </h2>
            {props.isVerified ? (
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-territory-brand sm:h-[18px] sm:w-[18px]"
                aria-label="Perfil verificado"
              />
            ) : null}
          </div>
          <p className="mt-0.5 truncate text-[0.82rem] text-territory-muted sm:mt-1 sm:text-sm">{props.userEmail}</p>
          <div className="mt-1 hidden flex-wrap items-center gap-x-2 gap-y-1 text-xs text-territory-muted sm:flex">
            {props.handle ? <span>@{props.handle}</span> : <span>Sem nome público</span>}
            <span aria-hidden="true">·</span>
            <span>{getProfileTypeLabel(displayedProfile)}</span>
          </div>
        </div>

        <div className="hidden shrink-0 items-center gap-2 sm:flex">
          {props.canOpenPublicProfile ? (
            <Button
              type="button"
              variant="outline"
              className="border-territory-border bg-territory-surface text-territory-ink"
              onClick={() => navigate(buildPublicProfileUrl(props.handle))}
            >
              <Globe2 className="mr-2 h-4 w-4" />
              Ver público
            </Button>
          ) : null}
          {editorProfileId ? (
            <Button type="button" onClick={openEditor}>
              <Pencil className="mr-2 h-4 w-4" />
              Editar
            </Button>
          ) : null}
        </div>
      </div>

      <div className="mt-4 hidden gap-2 border-t border-territory-border pt-4 text-sm sm:grid sm:grid-cols-3">
        <div className="flex min-h-11 items-center gap-2 text-territory-muted">
          <MapPin className="h-4 w-4 shrink-0 text-territory-brand" aria-hidden="true" />
          <span className="truncate">
            {props.territoryLabel || "Território não definido"}
          </span>
        </div>
        <div className="flex min-h-11 items-center gap-2 text-territory-muted">
          <Users className="h-4 w-4 shrink-0 text-territory-brand" aria-hidden="true" />
          <span>{profileCount === 1 ? "1 perfil" : `${profileCount} perfis`}</span>
        </div>
        <div className="flex min-h-11 items-center gap-2 text-territory-muted">
          <Bell className="h-4 w-4 shrink-0 text-territory-brand" aria-hidden="true" />
          <span>
            {props.notifications.unread > 0
              ? `${props.notifications.unread} não lidas`
              : "Notificações em dia"}
          </span>
        </div>
      </div>

      {completenessProfile ? (
        <div className="mt-4 hidden border-t border-territory-border pt-4 md:block">
          <ProfileCompletenessWidget profile={completenessProfile} />
        </div>
      ) : null}
    </section>
  );
}
