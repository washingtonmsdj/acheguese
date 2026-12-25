import { useState } from "react";
import { AddressEditor } from "@/core/business/components/settings/AddressEditor";
import { LocationPickerSheet } from "@/core/maps/components/LocationPickerSheet";
import { useActiveBusinessDashboardContext } from "@/modules/business/dashboard/businessDashboardContext";
import { useBusinessEdit } from "@/modules/business/hooks/useBusinessEdit";
import { BusinessManagementIdentity } from "../components/BusinessManagementIdentity";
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
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";
import "./BusinessLocationPage.css";
import type { BusinessManagementIdentityData } from "../components/BusinessManagementIdentity";
import { businessLocationInitialAddress } from "./businessLocationInitial";

type Address = Parameters<typeof AddressEditor>[0]["address"];

export default function BusinessLocationPage() {
  const { businessId, business, publicUrl } =
    useActiveBusinessDashboardContext();
  const initial: Address = businessLocationInitialAddress(business);
  // A Central renderiza o Outlet sem key: trocar de empresa mantém esta
  // página montada. O rascunho é chaveado pela empresa dona — sem isso, o
  // endereço editado da empresa anterior aparecia na tela da atual e salvar
  // gravava o endereço de uma empresa na outra.
  const [draftState, setDraftState] = useState<{
    ownerBusinessId: string;
    draft: Address;
  } | null>(null);
  const draft =
    draftState?.ownerBusinessId === businessId ? draftState.draft : null;
  const setDraft = (next: Address | null) =>
    setDraftState(
      next ? { ownerBusinessId: businessId, draft: next } : null,
    );
  const edit = useBusinessEdit({
    // Só limpa o rascunho da empresa que o recibo confirma ter salvo.
    onSuccess: (receipt) =>
      setDraftState((current) =>
        current?.ownerBusinessId === receipt.profile_id ? null : current,
      ),
  });
  const address = draft ?? initial;
  const changed = JSON.stringify(address) !== JSON.stringify(initial);
  return (
    <BusinessLocationView
      showIdentity={false}
      showSteps={false}
      business={business}
      publicUrl={publicUrl}
      address={address}
      changed={changed}
      isSaving={edit.isLoading}
      error={edit.error ? getFriendlyErrorMessage(edit.error, "Erro ao salvar localização.") : undefined}
      onChange={setDraft}
      onDiscard={() => setDraft(null)}
      onSave={async () => {
        await edit.updateBusiness({
          id: businessId,
          data: {
            location_id: business.location_id ?? undefined,
            address_street: address.street,
            address_number: address.number,
            address_complement: address.complement,
            postal_code: address.postal_code,
            city: address.city,
            state: address.state,
            neighborhood: address.neighborhood,
            latitude: address.latitude,
            longitude: address.longitude,
          },
        });
      }}
    />
  );
}

interface BusinessLocationViewProps {
  showIdentity?: boolean;
  showSteps?: boolean;
  business: BusinessManagementIdentityData;
  publicUrl?: string | null;
  address: Address;
  changed: boolean;
  isSaving: boolean;
  error?: string;
  onChange: (address: Address) => void;
  onDiscard: () => void;
  onSave: () => Promise<void>;
}

export function BusinessLocationView({
  showIdentity = true,
  showSteps = showIdentity,
  business,
  publicUrl,
  address,
  changed,
  isSaving,
  error,
  onChange,
  onDiscard,
  onSave,
}: BusinessLocationViewProps) {
  const hasPin =
    address.latitude !== undefined && address.longitude !== undefined;
  const updateAddress = (next: Address) => {
    const locatorChanged = [
      "street",
      "number",
      "postal_code",
      "neighborhood",
      "city",
      "state",
    ].some(
      (field) =>
        next[field as keyof Address] !== address[field as keyof Address],
    );
    const coordinatesChanged =
      next.latitude !== address.latitude ||
      next.longitude !== address.longitude;
    onChange(
      locatorChanged && !coordinatesChanged
        ? { ...next, latitude: undefined, longitude: undefined }
        : next,
    );
  };
  return (
    <div className="business-location">
      {showIdentity ? <BusinessManagementIdentity business={business} publicUrl={publicUrl} /> : null}
      {showSteps ? (
        <ol
          className="business-location__steps"
          aria-label="Etapas de edição da empresa"
        >
          {[
            { label: "Dados básicos", mobile: "Dados" },
            { label: "Fotos", mobile: "Fotos" },
            { label: "Horário", mobile: "Horário" },
            { label: "Localização", mobile: "Localização" },
            { label: "Produtos e serviços", mobile: "Serviços" },
          ].map(({ label, mobile }, index) => (
            <li
              key={label}
              aria-label={`Etapa ${index + 1}: ${label}`}
              aria-current={index === 3 ? "step" : undefined}
            >
              <span>{index + 1}</span>
              <small className="business-location__step-label">{label}</small>
              <small className="business-location__step-label--mobile">
                {mobile}
              </small>
            </li>
          ))}
        </ol>
      ) : null}
      <div className="business-location__grid">
        <form
          className="business-location__form"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!changed || isSaving) return;
            try {
              await onSave();
            } catch {
              /* Existing mutation reports the error; retain the draft. */
            }
          }}
        >
          <header className="biz-page-head">
            <div>
              <h1 className="business-management-title">Localização</h1>
              <p className="biz-lead">É o que coloca sua casinha no mapa e o &quot;Como chegar&quot; na sua página.</p>
            </div>
          </header>
          <AddressEditor
            className="business-location__fields space-y-0"
            showHeading={false}
            showCompleteness={false}
            compactCepButton
            address={address}
            onChange={updateAddress}
            features={{ cepLookup: true, coordinates: false }}
          />
          <section className="business-location__pin">
            <h2 className="biz-heading">Ponto no mapa</h2>
            <p className="biz-hint">
              {hasPin
                ? "Arraste o marcador ou toque no lugar certo."
                : "O mapa mostra o bairro. Toque onde fica a sua empresa e confirme."}
            </p>
            <LocationPickerSheet
              open={false}
              onOpenChange={() => undefined}
              inline
              requireAdjustment={!hasPin}
              initialLat={
                address.latitude ??
                business.location?.canonical_lat ??
                undefined
              }
              initialLng={
                address.longitude ??
                business.location?.canonical_lng ??
                undefined
              }
              initialZoom={13.5}
              onConfirm={(latitude, longitude) =>
                onChange({ ...address, latitude, longitude })
              }
            />
          </section>
          {error ? <p className="biz-error" role="alert">{error}</p> : null}
          <footer className="biz-actions">
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <button type="button" className="biz-button" data-quiet disabled={!changed || isSaving}>
                  Descartar
                </button>
              </AlertDialogTrigger>
              <AlertDialogContent className="w-[calc(100%-2rem)] rounded-3xl">
                <AlertDialogHeader>
                  <AlertDialogTitle>Descartar alterações?</AlertDialogTitle>
                  <AlertDialogDescription>
                    O endereço e o ponto do mapa voltarão à última versão salva.
                    As alterações desta tela serão perdidas.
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
            <button type="submit" className="biz-button" disabled={!changed || isSaving || !address.street?.trim()}>
              {isSaving ? "Salvando…" : "Salvar alterações"}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
}
