import { lazy, Suspense, useEffect, useState } from "react";
import { X } from "lucide-react";

import { PRELAUNCH_LOCKDOWN_ENABLED } from "@/app/config/releaseMode";
import { AUTH_PATHS } from "@/core/auth/constants/authFlow";
import { ConsentService } from "@/core/privacy/services/ConsentService";
import { useSessionUserId } from "@/core/session/hooks/useSessionUserId";
import { Button } from "@/shared/components/ui/button";
import "@/core/community-feed/styles/communityIdentity.css";
import type { ConsentPreferences } from "./ConsentPreferencesDialog";

const loadConsentPreferencesDialog = () => import("./ConsentPreferencesDialog");
const ConsentPreferencesDialog = lazy(loadConsentPreferencesDialog);

type ExistingConsent = {
  consent_type: string;
  granted: boolean;
};

export interface ConsentBannerContentProps {
  pathname: string;
}

export function ConsentBannerContent({ pathname }: ConsentBannerContentProps) {
  const userId = useSessionUserId();
  const [existingConsents, setExistingConsents] = useState<ExistingConsent[] | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showBanner, setShowBanner] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [preferences, setPreferences] = useState<ConsentPreferences>({
    necessary: true,
    analytics: false,
    marketing: false,
    geolocation: false,
  });

  useEffect(() => {
    let cancelled = false;

    setIsLoading(true);
    setSaveError(null);

    void ConsentService.getExistingConsents(userId ?? undefined)
      .then((consents) => {
        if (cancelled) return;
        setExistingConsents(consents);
      })
      .catch(() => {
        if (cancelled) return;
        // Falha na leitura nao deve suprimir a escolha do usuario.
        setExistingConsents(null);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => {
    if (isLoading || existingConsents?.length) {
      setShowBanner(false);
      return;
    }

    const timer = window.setTimeout(() => setShowBanner(true), 1000);
    return () => window.clearTimeout(timer);
  }, [existingConsents, isLoading]);

  const saveConsentPreferences = async (consents: ConsentPreferences) => {
    if (isSaving) return;

    setIsSaving(true);
    setSaveError(null);

    try {
      await ConsentService.saveConsentPreferences({
        userId: userId ?? undefined,
        preferences: {
          analytics: consents.analytics,
          marketing: consents.marketing,
          geolocation: consents.geolocation,
        },
        userAgent: navigator.userAgent,
      });
      setShowBanner(false);
      setShowDetails(false);
      setExistingConsents([
        { consent_type: "cookies", granted: true },
        { consent_type: "analytics", granted: consents.analytics },
        { consent_type: "marketing", granted: consents.marketing },
        { consent_type: "geolocation", granted: consents.geolocation },
        { consent_type: "privacy_policy", granted: true },
      ]);
    } catch {
      setSaveError("Não foi possível salvar suas preferências. Tente novamente.");
    } finally {
      setIsSaving(false);
    }
  };

  const isAuthSurface =
    pathname === AUTH_PATHS.login ||
    pathname === AUTH_PATHS.signup ||
    pathname === AUTH_PATHS.signupConfirmation ||
    pathname === AUTH_PATHS.termsAcceptance ||
    pathname === "/onboarding" ||
    pathname === AUTH_PATHS.passwordReset;
  const mobileBannerBottomClass =
    isAuthSurface
      ? "bottom-[calc(env(safe-area-inset-bottom)+0.75rem)]"
      : "bottom-[calc(env(safe-area-inset-bottom)+5.5rem)]";

  const rejectOptionalConsents = () => {
    void saveConsentPreferences({
      necessary: true,
      analytics: false,
      marketing: false,
      geolocation: false,
    });
  };

  const acceptAllConsents = () => {
    void saveConsentPreferences({
      necessary: true,
      analytics: true,
      marketing: true,
      geolocation: true,
    });
  };

  const warmPreferencesDialog = () => {
    void loadConsentPreferencesDialog();
  };

  if (pathname === "/onboarding") return null;
  if (PRELAUNCH_LOCKDOWN_ENABLED && pathname === "/") return null;
  if (!showBanner) return null;

  return (
    <>
      <div
        data-consent-banner
        role="region"
        aria-label="Cookies"
        className={`community-scope [--territory-on-image:var(--on-brand)] fixed inset-x-3 ${mobileBannerBottomClass} z-50 mx-auto max-w-md rounded-2xl border border-territory-border bg-territory-surface p-3.5 font-sans text-territory-ink shadow-xl md:bottom-4 md:left-auto md:right-4 md:mx-0`}
      >
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1 text-[14px] leading-5 text-territory-muted">
            <strong className="font-semibold text-territory-ink">
              Usamos cookies.
            </strong>{" "}
            Fora os necessários, só com o seu sim.{" "}
            <button
              type="button"
              onMouseEnter={warmPreferencesDialog}
              onFocus={warmPreferencesDialog}
              onClick={() => setShowDetails(true)}
              className="relative inline min-h-0 font-medium text-territory-brand underline underline-offset-2 after:absolute after:-inset-x-2 after:-inset-y-3 after:content-['']"
            >
              Escolher quais
            </button>
          </div>
          <button
            type="button"
            onClick={() => setShowBanner(false)}
            className="-mr-2 -mt-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-territory-muted transition-colors hover:bg-territory-raised hover:text-territory-ink"
            aria-label="Fechar"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        {/* Rejeitar e aceitar com o mesmo peso: a escolha é da pessoa. */}
        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <Button
            className="h-11 rounded-xl bg-territory-brand/10 text-[15px] font-semibold text-territory-brand shadow-none hover:bg-territory-brand/15"
            onClick={rejectOptionalConsents}
            disabled={isSaving}
          >
            Rejeitar
          </Button>
          <Button
            className="h-11 rounded-xl bg-territory-brand text-[15px] font-semibold text-territory-on-brand shadow-none hover:bg-territory-brand/90"
            onClick={acceptAllConsents}
            disabled={isSaving}
          >
            Aceitar todos
          </Button>
        </div>
        {saveError ? (
          <p role="alert" className="mt-2 text-[13px] text-destructive">
            {saveError}
          </p>
        ) : null}
      </div>

      {showDetails ? (
        <Suspense fallback={null}>
          <ConsentPreferencesDialog
            open={showDetails}
            onOpenChange={setShowDetails}
            preferences={preferences}
            onPreferencesChange={setPreferences}
            onSave={() => {
              void saveConsentPreferences(preferences);
            }}
            isSaving={isSaving}
            saveError={saveError}
          />
        </Suspense>
      ) : null}
    </>
  );
}
