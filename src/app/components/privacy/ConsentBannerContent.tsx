import { lazy, Suspense, useEffect, useState } from "react";
import { X } from "lucide-react";

import { PRELAUNCH_LOCKDOWN_ENABLED } from "@/app/config/releaseMode";
import { AUTH_PATHS } from "@/core/auth/constants/authFlow";
import {
  ConsentService,
  ConsentSyncError,
  type ConsentRecord,
} from "@/core/privacy/services/ConsentService";
import { useSessionUserId } from "@/core/session/hooks/useSessionUserId";
import { Button } from "@/shared/components/ui/button";
import "@/core/community-feed/styles/communityIdentity.css";
import type { ConsentPreferences } from "./ConsentPreferencesDialog";

const loadConsentPreferencesDialog = () => import("./ConsentPreferencesDialog");
const ConsentPreferencesDialog = lazy(loadConsentPreferencesDialog);

type ExistingConsent = ConsentRecord;

const OPTIONAL_CONSENT_TYPES = ["analytics", "marketing", "geolocation"] as const;

/** Escolha completa = os tres opcionais decididos; registro solto (ex.: termos) nao suprime o banner. */
function hasCompleteChoice(consents: ExistingConsent[] | null): boolean {
  if (!consents) return false;
  return OPTIONAL_CONSENT_TYPES.every((type) =>
    consents.some((consent) => consent.consent_type === type),
  );
}

function preferencesFromRecords(records: ExistingConsent[]): ConsentPreferences {
  const granted = (type: string) =>
    records.some((r) => r.consent_type === type && r.granted);
  return {
    necessary: true,
    analytics: granted("analytics"),
    marketing: granted("marketing"),
    geolocation: granted("geolocation"),
  };
}

const PENDING_SYNC_MESSAGE =
  "Sua escolha já vale neste navegador, mas ainda não foi confirmada na sua conta. Conclua para ela valer em todos os aparelhos.";

export interface ConsentBannerContentProps {
  pathname: string;
}

function ConsentSaveError({
  message,
  className,
  onRetry,
  isSaving,
}: {
  message: string;
  className: string;
  onRetry: () => void;
  isSaving: boolean;
}) {
  return (
    <div className={className}>
      <p role="alert" className="text-destructive">
        {message}
      </p>
      <Button
        variant="outline"
        size="sm"
        className="mt-2 min-h-11 rounded-full border-territory-border bg-territory-surface px-4 text-sm font-semibold text-territory-ink hover:bg-territory-raised"
        onClick={onRetry}
        disabled={isSaving}
      >
        Concluir na conta
      </Button>
    </div>
  );
}

export function ConsentBannerContent({ pathname }: ConsentBannerContentProps) {
  const userId = useSessionUserId();
  const [existingConsents, setExistingConsents] = useState<ExistingConsent[] | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showBanner, setShowBanner] = useState(false);
  const [hasPendingSync, setHasPendingSync] = useState(false);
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
        if (consents?.length) setPreferences(preferencesFromRecords(consents));
        // Divergencia local x conta nao fica silenciosa: banner volta com
        // a escolha pendente pre-preenchida e caminho de conclusao.
        const pendingSync = ConsentService.getPendingConsentSync(userId ?? undefined);
        // O banner so conclui pendencia dos tipos dele; outro tipo
        // (ex.: notificacoes) se conclui na pagina da conta.
        const pending = pendingSync?.records.some((r) =>
          (OPTIONAL_CONSENT_TYPES as readonly string[]).includes(r.consent_type),
        )
          ? pendingSync
          : null;
        setHasPendingSync(Boolean(pending));
        if (pending) {
          // Pendencia pode ser de um tipo so (pagina da conta): so os
          // tipos presentes sobrescrevem a escolha atual.
          setPreferences((current) => {
            const next = { ...current };
            for (const type of OPTIONAL_CONSENT_TYPES) {
              const record = pending.records.find((r) => r.consent_type === type);
              if (record) next[type] = record.granted;
            }
            return next;
          });
          setSaveError(PENDING_SYNC_MESSAGE);
        }
      })
      .catch(() => {
        if (cancelled) return;
        // Falha na leitura nao apaga a escolha local nem a apresenta como
        // confirmada na conta.
        const local = ConsentService.getLocalConsentRecords();
        setExistingConsents(local);
        if (local?.length) setPreferences(preferencesFromRecords(local));
        if (!hasCompleteChoice(local)) {
          setSaveError(
            "Não foi possível confirmar suas preferências na conta. Sua escolha neste navegador continua valendo.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => {
    if (isLoading || (hasCompleteChoice(existingConsents) && !hasPendingSync)) {
      setShowBanner(false);
      return;
    }

    const timer = window.setTimeout(() => setShowBanner(true), 1000);
    return () => window.clearTimeout(timer);
  }, [existingConsents, hasPendingSync, isLoading]);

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
      setHasPendingSync(false);
      setExistingConsents([
        { consent_type: "cookies", granted: true },
        { consent_type: "analytics", granted: consents.analytics },
        { consent_type: "marketing", granted: consents.marketing },
        { consent_type: "geolocation", granted: consents.geolocation },
        { consent_type: "privacy_policy", granted: true },
      ]);
    } catch (error) {
      if (error instanceof ConsentSyncError && error.localApplied) {
        // Revogacao ja parou a medicao neste navegador; falta a conta.
        setHasPendingSync(true);
        setSaveError(PENDING_SYNC_MESSAGE);
      } else if (error instanceof ConsentSyncError) {
        setSaveError(
          "Não foi possível confirmar na sua conta e nada foi ativado neste navegador. Tente novamente.",
        );
      } else {
        setSaveError("Não foi possível salvar suas preferências. Tente novamente.");
      }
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
          <ConsentSaveError
            message={saveError}
            className="mt-2 text-[13px]"
            onRetry={() => void saveConsentPreferences(preferences)}
            isSaving={isSaving}
          />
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
