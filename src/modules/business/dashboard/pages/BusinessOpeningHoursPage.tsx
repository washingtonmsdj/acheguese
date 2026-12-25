import { useState, type FormEvent } from "react";
import type { BusinessHours } from "@/core/business/types/Business";
import { WEEK_DAYS, WEEK_DAY_LABELS } from "@/core/business/constants/weekDays";
import { OpeningHoursEditor } from "@/core/business/components/settings/OpeningHoursEditor";
import { useActiveBusinessDashboardContext } from "@/modules/business/dashboard/businessDashboardContext";
import { useBusinessEdit } from "@/modules/business/hooks/useBusinessEdit";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/shared/components/ui/alert-dialog";
import {
  getScheduleError,
  getSchedulePreview,
} from "@/core/business/utils/openingHoursPresentation";
import "./BusinessOpeningHoursPage.css";
import {
  BusinessManagementIdentity,
  type BusinessManagementIdentityData,
} from "@/modules/business/dashboard/components/BusinessManagementIdentity";

type DraftHours = Parameters<typeof OpeningHoursEditor>[0]["hours"];

// Normalize order only; do not fabricate schedules for missing days.
function scheduleKey(hours: DraftHours) {
  return JSON.stringify(
    WEEK_DAYS.map((day) => {
      const value = hours[day];
      return value
        ? [day, value.closed === true, value.open ?? "", value.close ?? ""]
        : [day];
    }),
  );
}

export default function BusinessOpeningHoursPage() {
  const { businessId, business, publicUrl } =
    useActiveBusinessDashboardContext();
  // A Central renderiza o Outlet sem key: trocar de empresa mantém esta
  // página montada. O rascunho é chaveado pela empresa dona — sem isso, os
  // horários editados da empresa anterior apareciam na tela da atual e
  // salvar gravava os horários de uma empresa na outra.
  const [draftState, setDraftState] = useState<{
    ownerBusinessId: string;
    draft: DraftHours;
  } | null>(null);
  const draft =
    draftState?.ownerBusinessId === businessId ? draftState.draft : null;
  const setDraft = (next: DraftHours | null) =>
    setDraftState(
      next ? { ownerBusinessId: businessId, draft: next } : null,
    );
  const hours = draft ?? business.horario_funcionamento ?? {};
  const changed =
    scheduleKey(hours) !== scheduleKey(business.horario_funcionamento ?? {});
  const invalidDays = WEEK_DAYS.filter((day) => getScheduleError(hours[day]));
  const valid = invalidDays.length === 0;
  const edit = useBusinessEdit({
    // Só limpa o rascunho da empresa que o recibo confirma ter salvo.
    onSuccess: (receipt) =>
      setDraftState((current) =>
        current?.ownerBusinessId === receipt.profile_id ? null : current,
      ),
  });
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!changed || !valid || edit.isLoading) return;
    const payload: BusinessHours = {};
    WEEK_DAYS.forEach((day) => {
      const value = hours[day];
      if (value)
        payload[day] = value.closed
          ? { open: "00:00", close: "00:00", closed: true }
          : { open: value.open!, close: value.close!, closed: false };
    });
    try {
      await edit.updateBusiness({
        id: businessId,
        data: { horario_funcionamento: payload },
      });
    } catch {
      /* The shared mutation displays the error and preserves the draft. */
    }
  };
  return (
    <BusinessOpeningHoursView
      showIdentity={false}
      businessName={business.name}
      businessIdentity={business}
      publicUrl={publicUrl}
      hours={hours}
      changed={changed}
      isSaving={edit.isLoading}
      onChange={setDraft}
      onSubmit={submit}
      onDiscard={() => setDraft(null)}
    />
  );
}

interface BusinessOpeningHoursViewProps {
  showIdentity?: boolean;
  businessName: string;
  businessIdentity?: BusinessManagementIdentityData;
  publicUrl: string | null;
  hours: DraftHours;
  changed: boolean;
  isSaving: boolean;
  onChange: (hours: DraftHours) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onDiscard: () => void;
}

/** Shared presentation used by the authenticated page and the isolated dev preview. */
export function BusinessOpeningHoursView({
  showIdentity = true,
  businessName,
  businessIdentity,
  publicUrl,
  hours,
  changed,
  isSaving,
  onChange,
  onSubmit,
  onDiscard,
}: BusinessOpeningHoursViewProps) {
  const invalidDays = WEEK_DAYS.filter((day) => getScheduleError(hours[day]));
  const valid = invalidDays.length === 0;
  return (
    <div className="business-hours-page">
      {showIdentity ? <BusinessManagementIdentity
        business={businessIdentity ?? { name: businessName }}
        publicUrl={publicUrl}
      /> : null}
      <header className="biz-page-head">
        <div>
          <h1 className="business-management-title">Horário de funcionamento</h1>
          <p className="biz-lead">Quem procura quer saber se você está aberto agora.</p>
        </div>
      </header>
      <div className="business-hours-page__layout">
        <form
          onSubmit={onSubmit}
          className="business-hours-page__form"
          aria-busy={isSaving}
        >
          <fieldset disabled={isSaving}>
            <legend className="sr-only">Horários semanais</legend>
            <OpeningHoursEditor hours={hours} onChange={onChange} />
          </fieldset>
          {!valid && (
            <p role="status" className="biz-error mt-4">
              Revise:{" "}
              {invalidDays.map((day) => WEEK_DAY_LABELS[day]).join(", ")}.
            </p>
          )}
          <footer className="biz-actions">
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <button
                  type="button"
                  className="biz-button"
                  data-quiet
                  aria-label="Descartar alterações"
                  disabled={!changed || isSaving}
                >
                  Descartar
                </button>
              </AlertDialogTrigger>
              <AlertDialogContent className="w-[calc(100%-2rem)] rounded-3xl">
                <AlertDialogHeader>
                  <AlertDialogTitle>Descartar alterações?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Os horários voltarão à última versão salva. Suas alterações
                    nesta tela serão perdidas.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel className="min-h-11">
                    Continuar editando
                  </AlertDialogCancel>
                  <AlertDialogAction className="min-h-11" onClick={onDiscard}>
                    Descartar alterações
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
            <button type="submit" className="biz-button" disabled={!changed || !valid || isSaving}>
              {isSaving ? "Salvando…" : "Salvar horários"}
            </button>
          </footer>
        </form>
        <aside className="business-hours-page__preview" aria-label="Prévia dos horários">
          <h2 className="biz-heading">Como vai aparecer</h2>
          <dl>
            {WEEK_DAYS.map((day) => {
              const value = hours[day];
              return (
                <div key={day} data-state={!value ? "unknown" : value.closed ? "closed" : "open"}>
                  <dt>{WEEK_DAY_LABELS[day]}</dt>
                  <dd>{getSchedulePreview(value)}</dd>
                </div>
              );
            })}
          </dl>
          <p className="biz-hint">
            {changed ? "Ainda não foi salvo." : "É o que está na sua página hoje."} Dia sem informação não aparece como aberto.
          </p>
        </aside>
      </div>
    </div>
  );
}
