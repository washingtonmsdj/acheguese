import { MessageCircle } from "lucide-react";

import { HouseRoof } from "@/core/community-feed/components/HouseRoof";
import { houseHeight } from "@/core/community-feed/components/houseHeight";
import { getPostTypeIcon } from "@/core/community-feed/components/postTypeIcon";
import type { PostSubject } from "@/core/community-feed/utils/postPresentation";
import "@/core/community-feed/styles/communityIdentity.css";

interface CommunityHillProps {
  subjects: ReadonlyArray<PostSubject>;
  activeId: string | null;
  onSelect: (id: string | null) => void;
  /** Ainda há publicações por carregar: a conta é do que já chegou. */
  hasMore?: boolean;
}

/** O morro: cada assunto do mural é uma casa, com a cor dele e quantas publicações tem. */
export function CommunityHill({
  subjects,
  activeId,
  onSelect,
  hasMore = false,
}: CommunityHillProps) {
  if (subjects.length === 0) return null;

  return (
    <section
      aria-labelledby="community-hill-title"
      className="community-hill -mx-4 -mt-3 border-b border-border pt-3 sm:mx-0 sm:rounded-b-[1.25rem]"
      data-chosen={activeId ? "" : undefined}
    >
      <h2
        id="community-hill-title"
        className="px-4 text-lg font-medium text-foreground"
      >
        O que tem no mural
      </h2>
      <div
        role="group"
        aria-label="Assuntos do mural"
        className="community-hill__street"
      >
        {subjects.map(({ id, label, count }, index) => {
          const Icon = getPostTypeIcon(id) ?? MessageCircle;
          const amount = `${count}${hasMore ? "+" : ""}`;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={activeId === id}
              aria-label={`${label}: ${amount}`}
              onClick={() => onSelect(activeId === id ? null : id)}
              className="community-house community-type"
              data-subject={id}
              style={
                { height: houseHeight(index) }
              }
            >
              <HouseRoof index={index} />
              <span className="community-house__window" aria-hidden="true">
                <Icon className="h-[1.125rem] w-[1.125rem]" />
              </span>
              <span className="text-xl font-semibold leading-6 tabular-nums">
                {amount}
              </span>
              <span className="mt-auto text-sm font-medium leading-5">
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
