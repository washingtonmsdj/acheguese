/**
 * BusinessSlugSection
 * Seção de identidade pública para criação/edição de empresa.
 */

import { useState } from "react";
import { BusinessIdentityField } from "@/core/public-identity/components/domains/BusinessIdentityField";
import {
  buildBusinessPublicUrlPreview,
} from "@/core/business/utils/businessPublicUrls";
import { IdentityImpactNotice } from "@/core/public-identity/components/IdentityImpactNotice";
import { IdentityChangeConfirmDialog } from "@/core/public-identity/components/IdentityChangeConfirmDialog";
import { getBusinessCreateFieldCopy } from "@/modules/business/components/create/businessCreateCopy";
import { buildPublicAbsoluteUrl } from "@/shared/config/publicAppOrigin";
import { Button } from "@/shared/components/ui/button";
import { evaluateBusinessSlugSafety } from "@/core/public-identity/domain/businessSlugSafety";
import { isBusinessSlugSafetyBypassAllowed } from "@/core/public-identity/domain/businessSlugSafety";

interface BusinessSlugSectionProps {
  slug: string;
  onSlugChange: (value: string) => void;
  originalSlug?: string;
  businessId?: string;
  isPremium?: boolean;
  category?: string;
  businessName?: string;
  isVerifiedOfficial?: boolean;
  stateName?: string;
  cityName?: string;
  districtName?: string;
  manualMode?: boolean;
  onManualModeChange?: (enabled: boolean) => void;
  onResetToAuto?: () => void;
  disabled?: boolean;
  onSaveWithIdentityChange?: () => void;
}

export function BusinessSlugSection({
  slug,
  onSlugChange,
  originalSlug = "",
  businessId,
  isPremium = false,
  category,
  businessName,
  isVerifiedOfficial = false,
  manualMode = true,
  onManualModeChange,
  onResetToAuto,
  disabled,
  onSaveWithIdentityChange,
}: BusinessSlugSectionProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const copy = getBusinessCreateFieldCopy(category);

  const canonicalPreviewFn = (value: string) => {
    if (!value) return "";
    return buildPublicAbsoluteUrl(buildBusinessPublicUrlPreview(value));
  };

  const previewFn = canonicalPreviewFn;

  const slugSafety =
    manualMode && businessName && slug
      ? evaluateBusinessSlugSafety({ businessName, slug })
      : null;

  const shouldShowSafetyWarning =
    slugSafety?.status === "review" &&
    !isBusinessSlugSafetyBypassAllowed({ isVerifiedOfficial });

  const originalUrl = originalSlug ? previewFn(originalSlug) : "";
  const newUrl = slug ? previewFn(slug) : "";

  return (
    <div className="grid gap-3">
      <div>
        <h3 className="text-[1.0625rem] font-semibold">Link da sua página</h3>
        <p className="text-[0.9375rem] text-muted-foreground">
          Você escolhe o final. A cidade e o bairro entram sozinhos.
        </p>
      </div>

      <BusinessIdentityField
        value={slug}
        onChange={onSlugChange}
        entityId={businessId}
        isPremium={isPremium}
        label={copy.identityLabel}
        previewFn={previewFn}
        showHistory={!!businessId}
        showCooldown={!!businessId}
        disabled={disabled || !manualMode}
        onSuggestionSelect={(suggestion) => onSlugChange(suggestion)}
        placeholder="ex: padaria-do-joao"
      />

      <div className="flex flex-wrap gap-2">
        {!manualMode && (
          <Button
            type="button"
            variant="link"
            className="h-auto min-h-11 px-0 text-base font-semibold"
            onClick={() => onManualModeChange?.(true)}
            disabled={disabled}
          >
            Escolher outro link
          </Button>
        )}
        {manualMode && (
          <Button
            type="button"
            variant="link"
            className="h-auto min-h-11 px-0 text-base font-semibold"
            onClick={() => {
              onResetToAuto?.();
              onManualModeChange?.(false);
            }}
            disabled={disabled}
          >
            Usar o nome da empresa
          </Button>
        )}
      </div>

      {!manualMode && (
        <p className="text-[0.9375rem] text-muted-foreground">
          O link acompanha o nome da empresa.
        </p>
      )}

      {shouldShowSafetyWarning && (
        <p className="text-[0.9375rem] font-medium text-warning">
          Este link está bem diferente do nome. Use algo mais próximo, para ninguém se confundir.
        </p>
      )}

      {originalSlug && (
        <IdentityImpactNotice
          entityType="business"
          originalValue={originalSlug}
          currentValue={slug}
          originalUrl={originalUrl}
          newUrl={newUrl}
        />
      )}

      <IdentityChangeConfirmDialog
        open={confirmOpen}
        entityType="business"
        onConfirm={() => {
          setConfirmOpen(false);
          onSaveWithIdentityChange?.();
        }}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
