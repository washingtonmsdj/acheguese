import { lazy, Suspense, useEffect, useState } from "react";
import { Cookie, Shield, X } from "lucide-react";

import { PRELAUNCH_LOCKDOWN_ENABLED } from "@/app/config/releaseMode";
import { AUTH_PATHS } from "@/core/auth/constants/authFlow";
import {
  ConsentService,
  ConsentSyncError,
  type ConsentRecord,
} from "@/core/privacy/services/ConsentService";
import { useSessionUserId } from "@/core/session/hooks/useSessionUserId";
import { Button } from "@/shared/components/ui/button";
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
        className="mt-2 h-8 rounded-lg border-territory-border bg-territory-surface px-3 text-xs font-semibold text-territory-ink hover:bg-territory-raised"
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
    isAuthSurface || pathname === "/"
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
      {isAuthSurface ? (
        <div
          data-consent-banner
          className={`fixed inset-x-4 ${mobileBannerBottomClass} z-50 mx-auto max-w-[20rem] rounded-[20px] border border-territory-border/70 bg-territory-surface/95 px-2.5 py-2 shadow-xl backdrop-blur-xl`}
        >
          <div className="grid grid-cols-[auto,1fr,auto] items-center gap-2">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-territory-brand/12 text-territory-brand">
              <Cookie className="h-3.5 w-3.5" aria-hidden="true" />
            </div>

            <div className="min-w-0">
              <p className="text-[0.66rem] font-semibold leading-none text-territory-ink">
                Cookies
              </p>
              <p className="mt-0.5 truncate text-[0.56rem] leading-none text-territory-muted">
                Segurança e preferências.
              </p>
            </div>

            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="sm"
                className="h-7 rounded-lg border-territory-border bg-territory-surface px-2 text-[0.62rem] font-medium text-territory-ink hover:bg-territory-raised"
                onClick={rejectOptionalConsents}
                disabled={isSaving}
              >
                Não
              </Button>
              <Button
                size="sm"
                className="h-7 rounded-lg bg-territory-brand px-2 text-[0.62rem] font-medium text-territory-on-image hover:bg-territory-brand/90"
                onClick={acceptAllConsents}
                disabled={isSaving}
              >
                OK
              </Button>
              <button
                type="button"
                onMouseEnter={warmPreferencesDialog}
                onFocus={warmPreferencesDialog}
                onClick={() => setShowDetails(true)}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-territory-muted transition-colors hover:bg-territory-raised hover:text-territory-ink"
                aria-label="Personalizar cookies"
              >
                <Shield className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setShowBanner(false)}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-territory-muted transition-colors hover:bg-territory-raised hover:text-territory-ink"
                aria-label="Fechar"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
          {saveError ? (
            <ConsentSaveError
              message={saveError}
              className="mt-2 text-[0.62rem]"
              onRetry={() => void saveConsentPreferences(preferences)}
              isSaving={isSaving}
            />
          ) : null}
        </div>
      ) : (
        <div
          data-consent-banner
          className={`fixed inset-x-3 ${mobileBannerBottomClass} z-50 mx-auto max-w-[calc(100vw-1.5rem)] rounded-2xl border border-territory-border/70 bg-territory-surface/95 p-2 shadow-2xl backdrop-blur-xl md:left-auto md:right-4 md:mx-0 md:w-[40rem] md:max-w-[40rem] md:rounded-2xl md:p-3.5`}
        >
          <div className="flex items-center gap-2 md:hidden">
            <div className="shrink-0 rounded-full bg-territory-brand/10 p-1.5">
              <Cookie className="h-3.5 w-3.5 text-territory-brand" aria-hidden="true" />
            </div>
            <p className="min-w-0 flex-1 truncate text-[0.7rem] font-medium leading-tight text-territory-ink">
              Usamos cookies para melhorar sua experiência.
            </p>
            <Button
              variant="outline"
              size="sm"
              className="h-7 shrink-0 rounded-lg border-territory-border bg-territory-surface px-2 text-[0.65rem] font-semibold text-territory-ink hover:bg-territory-raised"
              onClick={rejectOptionalConsents}
              disabled={isSaving}
            >
              Rejeitar
            </Button>
            <Button
              size="sm"
              className="h-7 shrink-0 rounded-lg bg-territory-brand px-2.5 text-[0.65rem] font-semibold text-territory-on-image hover:bg-territory-brand/90"
              onClick={acceptAllConsents}
              disabled={isSaving}
            >
              Aceitar
            </Button>
            <button
              type="button"
              onMouseEnter={warmPreferencesDialog}
              onFocus={warmPreferencesDialog}
              onClick={() => setShowDetails(true)}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-territory-muted transition-colors hover:bg-territory-raised hover:text-territory-ink"
              aria-label="Personalizar cookies"
            >
              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="hidden md:flex md:flex-nowrap md:items-center md:gap-3">
            <div className="shrink-0 rounded-full bg-territory-brand/10 p-2">
              <Cookie className="h-4 w-4 text-territory-brand" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="truncate text-sm font-semibold leading-tight text-territory-ink">
                Privacidade e Cookies
              </h3>
              <p className="mt-0.5 truncate text-xs leading-snug text-territory-muted">
                Utilizamos cookies e dados pessoais para melhorar sua experiência.
              </p>
            </div>
            <div className="flex shrink-0 flex-nowrap items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                className="h-9 whitespace-nowrap rounded-xl px-3 text-xs text-territory-muted hover:bg-territory-raised hover:text-territory-ink"
                onMouseEnter={warmPreferencesDialog}
                onFocus={warmPreferencesDialog}
                onClick={() => setShowDetails(true)}
              >
                Personalizar
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-9 whitespace-nowrap rounded-xl border-territory-border bg-territory-surface px-4 text-xs font-medium text-territory-ink hover:bg-territory-raised"
                onClick={rejectOptionalConsents}
                disabled={isSaving}
              >
                Rejeitar
              </Button>
              <Button
                size="sm"
                className="h-9 whitespace-nowrap rounded-xl bg-territory-brand px-4 text-xs font-semibold text-territory-on-image hover:bg-territory-brand/90"
                onClick={acceptAllConsents}
                disabled={isSaving}
              >
                Aceitar todos
              </Button>
              <button
                type="button"
                onClick={() => setShowBanner(false)}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-territory-muted transition-colors hover:bg-territory-raised hover:text-territory-ink"
                aria-label="Fechar"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
          {saveError ? (
            <ConsentSaveError
              message={saveError}
              className="mt-2 text-xs"
              onRetry={() => void saveConsentPreferences(preferences)}
              isSaving={isSaving}
            />
          ) : null}
        </div>
      )}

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
