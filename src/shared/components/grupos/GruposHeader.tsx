import React from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, Plus } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import {
  APP_MODULE_SLUGS,
  getAppModuleSlugFromPath,
} from "@/shared/config/moduleSlugs";

interface GruposHeaderProps {
  onCreateClick: () => void;
  backHref: string;
}

export function GruposHeader({ onCreateClick, backHref }: GruposHeaderProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const currentParams = new URLSearchParams(location.search);
  const isCommunityTabGroups =
    getAppModuleSlugFromPath(location.pathname) ===
      APP_MODULE_SLUGS.community && currentParams.get("tab") === "grupos";

  const handleBack = () => {
    if (isCommunityTabGroups) {
      const params = new URLSearchParams(location.search);
      params.set("tab", "feed");
      navigate(`${location.pathname}?${params.toString()}`);
      return;
    }
    navigate(backHref);
  };

  return (
    <div className="sticky top-0 z-40 border-b border-territory-border bg-territory-surface/95 backdrop-blur-lg">
      <div className="mx-auto flex min-h-13 w-full max-w-3xl min-w-0 items-center justify-between gap-2.5 px-3 sm:min-h-14 sm:px-4 md:px-6">
        <button
          type="button"
          onClick={handleBack}
          className="flex min-h-11 min-w-0 items-center gap-2 rounded-lg px-1 text-territory-ink transition-colors hover:text-territory-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-territory-focus"
        >
          <ArrowLeft
            className="h-4 w-4 shrink-0 sm:h-5 sm:w-5"
            aria-hidden="true"
          />
          <span className="truncate text-lg font-semibold">Grupos</span>
        </button>
        <Button
          size="sm"
          onClick={onCreateClick}
          className="h-11 shrink-0 gap-1.5 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
        >
          <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
          Criar
        </Button>
      </div>
    </div>
  );
}
