import { memo } from "react";
import { MessageCircle } from "lucide-react";

import { getPostTypeIcon } from "@/core/community-feed/components/postTypeIcon";
import { getPostTypeTag } from "@/core/community-feed/utils/postPresentation";
import "@/core/community-feed/styles/communityIdentity.css";

interface PostBadgesProps {
  /** Conversa comum e tipo desconhecido não levam etiqueta. */
  postType: string;
}

/** Nome do assunto, na cor dele. O ícone fica no selo, sobre a foto de quem publicou. */
export const PostBadges = memo<PostBadgesProps>(({ postType }) => {
  const label = getPostTypeTag(postType);
  if (!label) return null;

  return (
    <span
      className="community-type shrink-0 font-semibold"
      data-subject={postType}
    >
      {label}
    </span>
  );
});

PostBadges.displayName = "PostBadges";

/** Selo redondo no canto da foto: dá para reconhecer o assunto sem ler. */
export function PostSeal({ postType }: PostBadgesProps) {
  if (!getPostTypeTag(postType)) return null;
  const Icon = getPostTypeIcon(postType) ?? MessageCircle;

  return (
    <span
      className="community-subject absolute -bottom-1.5 -right-1.5 flex h-[1.375rem] w-[1.375rem] items-center justify-center rounded-full border-2 border-background bg-primary text-primary-foreground"
      data-subject={postType}
      aria-hidden="true"
    >
      <Icon className="h-3 w-3" strokeWidth={2.4} />
    </span>
  );
}
