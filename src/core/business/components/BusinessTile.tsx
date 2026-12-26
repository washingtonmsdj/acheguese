import { useState } from "react";

import { CATEGORY_CONFIGS } from "@/core/business/config/categoryFilters";
import { resolveMediaAssetSource } from "@/shared/media/mediaAssetReference";
import { normalizeBusinessCategoryId } from "@/shared/taxonomy/businessCategories";
import { getBusinessCategorySubject } from "@/shared/taxonomy/businessCategoryIdentity";
import { cn } from "@/shared/utils/cn";
import { getRequiredRecordValue } from "@/shared/utils/recordLookup";

import "@/core/community-feed/styles/communityIdentity.css";
import "./BusinessTile.css";

interface BusinessTileProps {
  category: unknown;
  /** Logo da empresa, como está guardada. Sem logo, ou se ela falhar, entra o ícone da categoria. */
  logoUrl?: string | null;
  className?: string;
}

/**
 * O quadradinho que representa uma empresa em listas, mapa e página: a logo
 * dela ou o ícone da categoria, sempre com a cor da categoria. É decorativo: o
 * nome vem escrito ao lado.
 */
export function BusinessTile({ category, logoUrl, className }: BusinessTileProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const { icon: Icon } = getRequiredRecordValue(
    CATEGORY_CONFIGS,
    normalizeBusinessCategoryId(category),
    CATEGORY_CONFIGS.outros,
  );
  const logoSource = resolveMediaAssetSource(logoUrl);
  const showLogo = logoSource !== null && failedUrl !== logoSource;

  return (
    <span
      className={cn("business-tile community-type", className)}
      data-subject={getBusinessCategorySubject(category)}
      aria-hidden="true"
    >
      {showLogo ? (
        <img
          src={logoSource}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailedUrl(logoSource)}
        />
      ) : (
        <Icon />
      )}
    </span>
  );
}
