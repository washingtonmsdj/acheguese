import { useRef, type ChangeEvent } from "react";
import { Camera, CheckCircle2 } from "lucide-react";
import { Link } from "react-router-dom";

import {
  buildProfileEditUrl,
  buildPublicProfileUrl,
} from "@/core/profiles/utils/publicProfileUrl";
import { resolveSafeProfileAvatarUrl } from "@/core/profiles/utils/profileVisibility";
import type {
  MultiProfileRecord,
  Profile as RuntimeProfile,
} from "@/core/profiles/services/multi-profile/types";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/shared/components/ui/avatar";

interface ProfileHeaderCompactProps {
  // Único perfil exibido (pessoal no hub). Sem fallback para o perfil
  // ativo da sessão: nome/foto/handle de outro perfil nunca vazam aqui.
  displayedProfile: MultiProfileRecord | RuntimeProfile | null;
  userEmail: string;
  isVerified: boolean;
  canOpenPublicProfile: boolean;
  handle: string;
  onAvatarChange: (
    event: ChangeEvent<HTMLInputElement>,
    profileId: string | null,
  ) => void;
}

function getInitials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

/** Quem está na conta: foto, nome e os dois caminhos do perfil. */
export function ProfileHeaderCompact({
  displayedProfile,
  userEmail,
  isVerified,
  canOpenPublicProfile,
  handle,
  onAvatarChange,
}: ProfileHeaderCompactProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const displayName = displayedProfile?.display_name || "Minha conta";
  const avatarUrl = resolveSafeProfileAvatarUrl(displayedProfile?.avatar_url);
  const editorProfileId = displayedProfile?.id;

  return (
    <section className="flex items-center gap-4 pb-5" data-account-identity>
      <div className="relative shrink-0">
        <Avatar className="h-[4.5rem] w-[4.5rem]">
          <AvatarImage src={avatarUrl} alt="" />
          <AvatarFallback className="bg-accent text-xl font-semibold text-accent-foreground">
            {getInitials(displayName)}
          </AvatarFallback>
        </Avatar>
        {editorProfileId ? (
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="absolute -bottom-3 -right-3 grid h-11 w-11 place-items-center"
          aria-label="Alterar foto de perfil"
        >
          <span className="grid h-7 w-7 place-items-center rounded-full bg-territory-brand text-territory-on-brand ring-2 ring-territory-canvas">
            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </button>
        ) : null}
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(event) => {
            // Alvo = perfil exibido aqui, nunca o perfil ativo da sessão.
            onAvatarChange(event, editorProfileId ?? null);
            // Permite escolher o mesmo arquivo de novo.
            event.target.value = "";
          }}
          aria-label="Enviar foto de perfil"
        />
      </div>

      <div className="min-w-0 flex-1">
        <h2 className="flex items-center gap-1.5 text-xl">
          <span className="truncate">{displayName}</span>
          {isVerified ? (
            <CheckCircle2
              className="h-[1.125rem] w-[1.125rem] shrink-0 text-territory-brand"
              aria-label="Perfil verificado"
            />
          ) : null}
        </h2>
        <p className="truncate text-territory-muted-strong">
          {handle ? `@${handle}` : userEmail}
        </p>
        <div className="flex flex-wrap gap-x-5 text-[0.9375rem] font-semibold text-territory-brand">
          {editorProfileId ? (
            <Link
              className="inline-flex min-h-11 items-center"
              to={buildProfileEditUrl(editorProfileId)}
            >
              Editar perfil
            </Link>
          ) : null}
          {canOpenPublicProfile ? (
            <Link
              className="inline-flex min-h-11 items-center"
              to={buildPublicProfileUrl(handle)}
            >
              Ver como os outros veem
            </Link>
          ) : null}
        </div>
      </div>
    </section>
  );
}
