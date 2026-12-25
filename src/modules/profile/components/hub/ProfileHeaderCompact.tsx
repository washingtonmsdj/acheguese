import { useRef, type ChangeEvent } from "react";
import { Camera, CheckCircle2 } from "lucide-react";
import { Link } from "react-router-dom";

import {
  buildProfileEditUrl,
  buildPublicProfileUrl,
} from "@/core/profiles/utils/publicProfileUrl";
import type {
  MultiProfileRecord,
  Profile as RuntimeProfile,
} from "@/core/profiles/services/multi-profile/types";
import type { ProfileRow } from "@/core/profiles/services/types";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/shared/components/ui/avatar";

interface ProfileHeaderCompactProps {
  activeProfile: MultiProfileRecord | RuntimeProfile | null;
  profile: MultiProfileRecord | RuntimeProfile | ProfileRow | null;
  userEmail: string;
  isVerified: boolean;
  canOpenPublicProfile: boolean;
  handle: string;
  onAvatarChange: (event: ChangeEvent<HTMLInputElement>) => void;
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
  activeProfile,
  profile,
  userEmail,
  isVerified,
  canOpenPublicProfile,
  handle,
  onAvatarChange,
}: ProfileHeaderCompactProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const displayName =
    activeProfile?.display_name || profile?.display_name || "Minha conta";
  const avatarUrl = activeProfile?.avatar_url || profile?.avatar_url;
  const editorProfileId = activeProfile?.id ?? profile?.id;

  return (
    <section className="flex items-center gap-4 pb-5" data-account-identity>
      <div className="relative shrink-0">
        <Avatar className="h-[4.5rem] w-[4.5rem]">
          <AvatarImage src={avatarUrl || undefined} alt="" />
          <AvatarFallback className="bg-accent text-xl font-semibold text-accent-foreground">
            {getInitials(displayName)}
          </AvatarFallback>
        </Avatar>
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
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={onAvatarChange}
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
