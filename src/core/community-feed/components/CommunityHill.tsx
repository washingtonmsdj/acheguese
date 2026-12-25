import type { CSSProperties, ReactNode } from "react";
import { MessageCircle } from "lucide-react";

import { getPostTypeIcon } from "@/core/community-feed/components/postTypeIcon";
import type { PostSubject } from "@/core/community-feed/utils/postPresentation";
import "@/core/community-feed/styles/communityIdentity.css";

/** Quatro coberturas que se repetem: laje com caixa d'água, meia-água, duas águas e laje com varal. */
const ROOFS: readonly ReactNode[] = [
  <>
    <path d="M0 18V13h86v5z" />
    <path d="M12 13V4.5q0-2 2-2h15q2 0 2 2V13z" fill="#4d8dff" />
    <path
      d="M10.5 2.5h22"
      fill="none"
      stroke="#2f6fe6"
      strokeWidth="2.5"
      strokeLinecap="round"
    />
  </>,
  <>
    <path d="M0 18v-4L86 3v15z" />
    <path data-tile="" d="M-1 14.5 87 3" strokeWidth="5" />
  </>,
  <>
    <path d="M2 18 43 3l41 15z" />
    <path
      data-tile=""
      d="M0 18 43 3l43 15"
      strokeWidth="5"
      strokeLinejoin="round"
    />
  </>,
  <>
    <path d="M0 18V13h86v5z" />
    <path
      data-tile=""
      d="M4 13V6M18 13V6M32 13V6M46 13V6M2 6h46"
      strokeWidth="2"
    />
    <path
      d="M66 13V1M60 4h12M62 1l8 6"
      fill="none"
      stroke="#8b97ad"
      strokeWidth="1.5"
    />
  </>,
];

/** Alturas da ladeira, em rem: nenhuma casa fica do tamanho da vizinha. */
const HEIGHTS = [6.5, 5.5, 7, 5.875, 7.375, 6.25, 7.125, 5.625, 6.75] as const;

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
                {
                  height: `${HEIGHTS.at(index % HEIGHTS.length)}rem`,
                } as CSSProperties
              }
            >
              <svg
                className="community-house__roof"
                viewBox="0 0 86 18"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                {ROOFS.at(index % ROOFS.length)}
              </svg>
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
