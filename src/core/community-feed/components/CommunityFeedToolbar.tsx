import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, Search, X } from "lucide-react";

import { COMMUNITY_FEED_COPY } from "@/core/community-feed/utils/communityCopy";
import {
  COMMUNITY_FEED_SORT_FILTERS,
  type CommunityFeedSortType,
} from "@/core/community-feed/utils/communityFeedTab";

interface CommunityFeedToolbarProps {
  searchText: string;
  onSearchTextChange: (value: string) => void;
  resultsCount: number;
  sort: CommunityFeedSortType;
  onSortChange: (sort: CommunityFeedSortType) => void;
  /** Com um assunto aberto, a linha oferece a volta para o mural inteiro. */
  onShowAll?: () => void;
}

/** Uma linha só: lupa e ordem do mural; a busca abre por cima quando chamada. */
export function CommunityFeedToolbar({
  searchText,
  onSearchTextChange,
  resultsCount,
  sort,
  onSortChange,
  onShowAll,
}: CommunityFeedToolbarProps) {
  const term = searchText.trim();
  const [searchOpen, setSearchOpen] = useState(term.length > 0);
  const inputRef = useRef<HTMLInputElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const showSearch = searchOpen || term.length > 0;

  useEffect(() => {
    if (searchOpen) inputRef.current?.focus({ preventScroll: true });
  }, [searchOpen]);

  const closeSearch = () => {
    onSearchTextChange("");
    setSearchOpen(false);
    window.requestAnimationFrame(() => openerRef.current?.focus());
  };

  return (
    <div>
      {showSearch ? (
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          {/* 16px: abaixo disso o iPhone amplia a tela ao focar. */}
          <input
            ref={inputRef}
            type="search"
            value={searchText}
            onChange={(event) => onSearchTextChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") closeSearch();
            }}
            placeholder={COMMUNITY_FEED_COPY.searchPlaceholder}
            aria-label={COMMUNITY_FEED_COPY.searchAriaLabel}
            className="min-h-11 w-full min-w-0 rounded-full border-0 bg-muted py-2 pl-11 pr-12 text-base text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-search-cancel-button]:hidden"
          />
          <button
            type="button"
            onClick={closeSearch}
            aria-label="Fechar busca"
            className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <div className="flex min-h-11 items-center justify-between gap-2">
        <p
          role="status"
          aria-live="polite"
          className={
            term ? "min-w-0 truncate text-sm text-muted-foreground" : "sr-only"
          }
        >
          {term
            ? `${resultsCount} ${resultsCount === 1 ? "resultado" : "resultados"} para "${term}"`
            : ""}
        </p>
        {onShowAll && !term ? (
          <button
            type="button"
            onClick={onShowAll}
            className="-ml-1.5 inline-flex min-h-11 items-center gap-0.5 rounded-lg px-1 text-[0.9375rem] font-medium text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            Ver tudo
          </button>
        ) : null}
        {!onShowAll && !term && !showSearch ? (
          <button
            ref={openerRef}
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label={COMMUNITY_FEED_COPY.searchAriaLabel}
            className="-ml-1 inline-flex min-h-11 items-center gap-2 rounded-full px-1 text-[0.9375rem] text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Search className="h-5 w-5" aria-hidden="true" />
            {COMMUNITY_FEED_COPY.searchPlaceholder}
          </button>
        ) : null}
        <span className="relative ml-auto shrink-0">
          <select
            value={sort}
            onChange={(event) =>
              onSortChange(event.target.value as CommunityFeedSortType)
            }
            aria-label={COMMUNITY_FEED_COPY.sortAriaLabel}
            className="h-11 cursor-pointer appearance-none bg-transparent pl-2 pr-6 text-right text-base font-medium text-primary outline-none focus-visible:rounded-lg focus-visible:ring-2 focus-visible:ring-ring sm:text-[0.9375rem]"
          >
            {COMMUNITY_FEED_SORT_FILTERS.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-0 top-1/2 h-4 w-4 -translate-y-1/2 text-primary"
            aria-hidden="true"
          />
        </span>
      </div>
    </div>
  );
}
