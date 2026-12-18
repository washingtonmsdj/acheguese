import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Navigation, RefreshCw, ShieldAlert, ShieldCheck, UserCheck } from "lucide-react";

import { getDriverRideActionAvailability } from "@/core/mobility/core/DriverRideActionPolicy";
import { OperationalVerificationService } from "@/core/mobility/services/OperationalVerificationService";
import type { VerificationStatusSummary } from "@/core/mobility/types/OperationalVerification";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";

interface DriverPassengerRideProgressionProps {
  rideId: string;
  status: string;
  disabled?: boolean;
  onStartPickupRoute?: (rideId: string) => Promise<boolean> | boolean | void;
  onConfirmBoarding?: (
    rideId: string,
    pin?: string,
  ) => Promise<boolean> | boolean | void;
}

type VerificationReadState = "idle" | "loading" | "ready" | "error";
type ActionKind = "pickup" | "boarding";

/**
 * Todo o estado local e amarrado ao rideId que o produziu. Trocar de
 * corrida nunca reaproveita PIN, verificacao, erro ou acao em voo da
 * corrida anterior, e resposta tardia de outra corrida e descartada.
 */
interface RideBound<T> {
  rideId: string;
  value: T;
}

export function DriverPassengerRideProgression({
  rideId,
  status,
  disabled = false,
  onStartPickupRoute,
  onConfirmBoarding,
}: DriverPassengerRideProgressionProps) {
  const normalizedRideId = typeof rideId === "string" ? rideId.trim() : "";
  const actions = useMemo(
    () => getDriverRideActionAvailability(status),
    [status],
  );
  const [verificationEntry, setVerificationEntry] =
    useState<RideBound<VerificationStatusSummary | null> | null>(null);
  const [verificationStateEntry, setVerificationStateEntry] =
    useState<RideBound<VerificationReadState> | null>(null);
  const [pinEntry, setPinEntry] = useState<RideBound<string> | null>(null);
  const [actionInFlight, setActionInFlight] =
    useState<RideBound<ActionKind> | null>(null);
  const [actionError, setActionError] =
    useState<RideBound<string> | null>(null);

  const currentRideIdRef = useRef(normalizedRideId);
  currentRideIdRef.current = normalizedRideId;
  const loadGenerationRef = useRef(0);

  const verification =
    verificationEntry?.rideId === normalizedRideId
      ? verificationEntry.value
      : null;
  const verificationState: VerificationReadState =
    verificationStateEntry?.rideId === normalizedRideId
      ? verificationStateEntry.value
      : actions.canConfirmBoarding && normalizedRideId
        ? "loading"
        : "idle";
  const pin = pinEntry?.rideId === normalizedRideId ? pinEntry.value : "";
  const busyKind =
    actionInFlight?.rideId === normalizedRideId ? actionInFlight.value : null;
  const currentActionError =
    actionError?.rideId === normalizedRideId ? actionError.value : null;

  const loadVerification = useCallback(async () => {
    const targetRideId = normalizedRideId;
    if (!actions.canConfirmBoarding || !targetRideId) {
      setVerificationEntry(null);
      setVerificationStateEntry(null);
      setPinEntry((current) =>
        current?.rideId === targetRideId ? null : current,
      );
      return;
    }

    const generation = ++loadGenerationRef.current;
    setVerificationStateEntry({ rideId: targetRideId, value: "loading" });
    const result =
      await OperationalVerificationService.getVerificationStatusSummaryResult(
        targetRideId,
      );

    if (
      generation !== loadGenerationRef.current ||
      currentRideIdRef.current !== targetRideId
    ) {
      return;
    }

    if (!result.success) {
      setVerificationEntry({ rideId: targetRideId, value: null });
      setVerificationStateEntry({ rideId: targetRideId, value: "error" });
      return;
    }

    setVerificationEntry({
      rideId: targetRideId,
      value: result.data ?? null,
    });
    setVerificationStateEntry({ rideId: targetRideId, value: "ready" });
  }, [actions.canConfirmBoarding, normalizedRideId]);

  useEffect(() => {
    void loadVerification();
    return () => {
      loadGenerationRef.current += 1;
    };
  }, [loadVerification]);

  const handleStartPickupRoute = async () => {
    if (!onStartPickupRoute || disabled || busyKind || !normalizedRideId) return;

    const targetRideId = normalizedRideId;
    setActionError(null);
    setActionInFlight({ rideId: targetRideId, value: "pickup" });
    try {
      await onStartPickupRoute(targetRideId);
    } catch {
      if (currentRideIdRef.current === targetRideId) {
        setActionError({
          rideId: targetRideId,
          value:
            "Não foi possível iniciar o deslocamento. Tente novamente.",
        });
      }
    } finally {
      setActionInFlight((current) =>
        current?.rideId === targetRideId ? null : current,
      );
    }
  };

  const handleConfirmBoarding = async () => {
    if (
      !onConfirmBoarding ||
      disabled ||
      busyKind ||
      !normalizedRideId ||
      verificationState !== "ready"
    ) {
      return;
    }

    const requiresPin = verification?.isRequired === true && !verification.verified;
    if (requiresPin && !OperationalVerificationService.isValidPINFormat(pin)) {
      return;
    }

    const targetRideId = normalizedRideId;
    const submittedPin = requiresPin ? pin : undefined;
    setActionError(null);
    setActionInFlight({ rideId: targetRideId, value: "boarding" });
    try {
      const applied = await onConfirmBoarding(targetRideId, submittedPin);

      if (currentRideIdRef.current !== targetRideId) return;

      if (applied === false) {
        await loadVerification();
        return;
      }

      setPinEntry((current) =>
        current?.rideId === targetRideId ? null : current,
      );
    } catch {
      if (currentRideIdRef.current === targetRideId) {
        setActionError({
          rideId: targetRideId,
          value:
            "Não foi possível confirmar o embarque. Confira o PIN e tente novamente.",
        });
      }
    } finally {
      setActionInFlight((current) =>
        current?.rideId === targetRideId ? null : current,
      );
    }
  };

  if (!normalizedRideId) return null;

  if (actions.canStartPickupRoute && onStartPickupRoute) {
    return (
      <div className="mb-2 rounded-xl border border-primary/20 bg-primary/5 p-3">
        <p className="mb-2 text-xs text-muted-foreground">
          Confirme quando iniciar o deslocamento até o passageiro.
        </p>
        {currentActionError && (
          <p role="alert" className="mb-2 text-xs text-destructive">
            {currentActionError}
          </p>
        )}
        <Button
          type="button"
          size="sm"
          className="w-full"
          disabled={disabled || busyKind !== null}
          onClick={handleStartPickupRoute}
        >
          {busyKind === "pickup" ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Navigation className="mr-2 h-4 w-4" />
          )}
          Estou a caminho do passageiro
        </Button>
      </div>
    );
  }

  if (!actions.canConfirmBoarding || !onConfirmBoarding) return null;

  if (verificationState === "loading" || verificationState === "idle") {
    return (
      <div className="mb-2 flex items-center gap-2 rounded-xl border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Validando protocolo de embarque...
      </div>
    );
  }

  if (verificationState === "error") {
    return (
      <div className="mb-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3">
        <div className="flex items-start gap-2">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-foreground">
              Embarque bloqueado por segurança
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Não foi possível confirmar se esta corrida exige PIN. O embarque
              continuará bloqueado até a verificação responder.
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-3 w-full"
          disabled={disabled || busyKind !== null}
          onClick={() => void loadVerification()}
        >
          <RefreshCw className="mr-2 h-3.5 w-3.5" />
          Tentar novamente
        </Button>
      </div>
    );
  }

  const pinRequired = verification?.isRequired === true;
  const pinVerified = verification?.verified === true;
  const attemptsRemaining = verification?.attemptsRemaining;
  const attemptsExhausted =
    pinRequired && !pinVerified && attemptsRemaining === 0;
  const pinReady = !pinRequired || pinVerified || pin.length === 4;

  return (
    <div className="mb-2 rounded-xl border border-primary/20 bg-primary/5 p-3">
      <div className="flex items-start gap-2">
        {pinVerified ? (
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" />
        ) : (
          <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        )}
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-foreground">
            Confirmar embarque do passageiro
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {pinRequired
              ? pinVerified
                ? "PIN validado. Confirme somente com o passageiro já dentro do veículo."
                : "Solicite ao passageiro o PIN de 4 dígitos exibido no aplicativo dele."
              : "Esta corrida não exige PIN. Confirme somente com o passageiro já dentro do veículo."}
          </p>
        </div>
      </div>

      {currentActionError && (
        <p role="alert" className="mt-3 text-xs text-destructive">
          {currentActionError}
        </p>
      )}

      {pinRequired && !pinVerified && !attemptsExhausted && (
        <div className="mt-3 space-y-2">
          <Input
            value={pin}
            onChange={(event) =>
              setPinEntry({
                rideId: normalizedRideId,
                value: event.target.value.replace(/\D/g, "").slice(0, 4),
              })
            }
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={4}
            aria-label="PIN de embarque"
            placeholder="0000"
            className="text-center font-mono text-lg tracking-[0.35em]"
            disabled={disabled || busyKind !== null}
          />
          {typeof attemptsRemaining === "number" && (
            <p className="text-[11px] text-muted-foreground">
              {attemptsRemaining} tentativa(s) restante(s). O limite é controlado
              pelo servidor.
            </p>
          )}
        </div>
      )}

      {attemptsExhausted ? (
        <div className="mt-3 rounded-lg border border-destructive/20 bg-destructive/5 p-2 text-xs text-destructive">
          Limite de tentativas atingido. Peça ao passageiro para gerar um novo PIN
          antes de tentar novamente.
        </div>
      ) : (
        <Button
          type="button"
          size="sm"
          className="mt-3 w-full"
          disabled={
            disabled ||
            busyKind !== null ||
            !pinReady
          }
          onClick={handleConfirmBoarding}
        >
          {busyKind === "boarding" ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <UserCheck className="mr-2 h-4 w-4" />
          )}
          {pinRequired && !pinVerified
            ? "Validar PIN e confirmar embarque"
            : "Confirmar passageiro embarcado"}
        </Button>
      )}
    </div>
  );
}
