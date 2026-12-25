import React from "react";
import { UserRound } from "lucide-react";

import type { PostType } from "@/core/posts/types";
import { useSessionContext } from "@/core/session";
import { cn } from "@/shared/utils/cn";
import { resolveAvatarSource } from "@/shared/media/avatarSource";

interface CommunityComposerEntryProps {
  communityName: string;
  onOpenCreatePost: (defaultType?: PostType) => void;
  id?: string;
  className?: string;
  avatarUrl?: string | null;
}

export function CommunityComposerEntry({
  communityName,
  onOpenCreatePost,
  id,
  className,
  avatarUrl,
}: CommunityComposerEntryProps) {
  const { activeProfile } = useSessionContext();
  const resolvedAvatarUrl = avatarUrl ?? activeProfile?.avatarUrl ?? null;
  const openComposer = () => onOpenCreatePost("discussao");

  return (
    <section
      id={id}
      data-community-composer="entry"
      className={cn("min-w-0", className)}
      aria-label="Criar publicação"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="flex h-[2.375rem] w-[2.375rem] shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-muted-foreground">
          {resolveAvatarSource(resolvedAvatarUrl) ? (
            <img
              src={resolveAvatarSource(resolvedAvatarUrl) ?? undefined}
              alt=""
              className="h-full w-full object-cover"
              loading="lazy"
            />
          ) : (
            <UserRound className="h-4 w-4" aria-hidden="true" />
          )}
        </span>
        <input
          type="text"
          value=""
          readOnly
          onClick={openComposer}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") openComposer();
          }}
          placeholder={"O que está acontecendo aí?"}
          aria-label={`Criar publicação em ${communityName}`}
          className="min-h-11 min-w-0 flex-1 cursor-text rounded-full border-0 bg-muted px-4 text-base text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-primary/30"
        />
      </div>
    </section>
  );
}
