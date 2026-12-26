import type { ComponentProps } from "react";
import { Input } from "@/shared/components/ui/input";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { OpeningHoursEditor } from "@/core/business/components/settings/OpeningHoursEditor";
import { TerritorialSelector } from "@/core/location/components/TerritorialSelector";
import { BusinessField } from "@/modules/business/components/BusinessField";
import { getBusinessCreateFieldCopy } from "./businessCreateCopy";

type WeekHours = ComponentProps<typeof OpeningHoursEditor>["hours"];

interface SelectedLocationData {
  stateId: string;
  cityId: string;
  neighborhoodId: string;
  stateName: string;
  cityName: string;
  neighborhoodName: string;
}

interface ContactLocationStepProps {
  mode: "location" | "contact";
  category: string;
  phone: string;
  whatsapp: string;
  email: string;
  locationId: string | null;
  locationData: SelectedLocationData | null;
  /** Já vêm escolhidos; a pessoa só troca se a empresa for de outro lugar. */
  preferredStateName?: string | null;
  preferredCityName?: string | null;
  addressStreet: string;
  addressNumber: string;
  addressComplement: string;
  postalCode: string;
  hours: WeekHours;
  selectedModos: string[];
  errors: Record<string, string>;
  onPhoneChange: (value: string) => void;
  onWhatsappChange: (value: string) => void;
  onEmailChange: (value: string) => void;
  onLocationChange: (locationId: string | null, locationData: SelectedLocationData | null) => void;
  onAddressStreetChange: (value: string) => void;
  onAddressNumberChange: (value: string) => void;
  onAddressComplementChange: (value: string) => void;
  onPostalCodeChange: (value: string) => void;
  onHoursChange: (hours: WeekHours) => void;
  onModosChange: (modos: string[]) => void;
  onBack: () => void;
  onNext: () => void;
}

const MODOS_ATENDIMENTO = [
  { id: "presencial", label: "Atendimento presencial", hint: "O cliente vai até você." },
  { id: "delivery", label: "Delivery", hint: "Você leva o pedido até o cliente." },
  { id: "domicilio", label: "A domicílio", hint: "Você faz o serviço na casa do cliente." },
  { id: "online", label: "Online", hint: "Por mensagem, chamada ou site." },
];

export function ContactLocationStep({
  mode,
  category,
  phone,
  whatsapp,
  email,
  locationId,
  locationData,
  preferredStateName,
  preferredCityName,
  addressStreet,
  addressNumber,
  addressComplement,
  postalCode,
  hours,
  selectedModos,
  errors,
  onPhoneChange,
  onWhatsappChange,
  onEmailChange,
  onLocationChange,
  onAddressStreetChange,
  onAddressNumberChange,
  onAddressComplementChange,
  onPostalCodeChange,
  onHoursChange,
  onModosChange,
  onBack,
  onNext,
}: ContactLocationStepProps) {
  const copy = getBusinessCreateFieldCopy(category);

  const handleModoToggle = (modoId: string, checked: boolean) => {
    if (checked) {
      onModosChange(Array.from(new Set([...selectedModos, modoId])));
      return;
    }
    onModosChange(selectedModos.filter((modo) => modo !== modoId));
  };

  const actions = (
    <div className="biz-actions">
      <button type="button" className="biz-button" data-quiet onClick={onBack}>Voltar</button>
      <button type="button" className="biz-button" onClick={onNext}>Continuar</button>
    </div>
  );

  if (mode === "location") {
    return (
      <section className="biz-section">
        <header>
          <h2>Localização</h2>
          <p>O bairro decide em qual lista e em qual mapa você aparece.</p>
        </header>

        <div className="biz-group" id="location_id" tabIndex={-1}>
          <TerritorialSelector
            initialLocationId={locationId}
            onLocationChange={onLocationChange}
            preferredStateName={preferredStateName}
            preferredCityName={preferredCityName}
            labels={{ neighborhood: "Bairro" }}
          />
          {errors.location_id ? <p className="biz-error" role="alert">{errors.location_id}</p> : null}
          {locationData ? (
            <p className="rounded-2xl bg-territory-brand/10 px-4 py-3" role="status">
              Página principal em <strong className="font-semibold">{locationData.neighborhoodName}</strong>, {locationData.cityName} - {locationData.stateName}.
            </p>
          ) : null}
        </div>

        <div className="biz-group">
          <div>
            <h3>Endereço</h3>
            <p className="biz-hint">Pode deixar em branco se você não atende em um lugar fixo.</p>
          </div>
          <div className="biz-fields" data-columns="2">
            <BusinessField id="address_street" label="Rua" error={errors.address_street} wide>
              <Input id="address_street" value={addressStreet} onChange={(event) => onAddressStreetChange(event.target.value)} placeholder={copy.streetPlaceholder} aria-invalid={Boolean(errors.address_street)} />
            </BusinessField>
            <BusinessField id="address_number" label="Número">
              <Input id="address_number" value={addressNumber} onChange={(event) => onAddressNumberChange(event.target.value)} placeholder="123" />
            </BusinessField>
            <BusinessField id="postal_code" label="CEP" error={errors.postal_code}>
              <Input id="postal_code" inputMode="numeric" value={postalCode} onChange={(event) => onPostalCodeChange(event.target.value)} placeholder="40000-000" aria-invalid={Boolean(errors.postal_code)} />
            </BusinessField>
            <BusinessField id="address_complement" label="Complemento ou referência" wide>
              <Input id="address_complement" value={addressComplement} onChange={(event) => onAddressComplementChange(event.target.value)} placeholder={copy.complementPlaceholder} />
            </BusinessField>
          </div>
        </div>
        {actions}
      </section>
    );
  }

  return (
    <section className="biz-section">
      <header>
        <h2>Contato e horário</h2>
        <p>Um jeito de falar com você já basta para continuar.</p>
      </header>

      <div className="biz-group">
        <div className="biz-fields" data-columns="2">
          <BusinessField id="whatsapp" label="WhatsApp" error={errors.whatsapp}>
            <Input id="whatsapp" type="tel" value={whatsapp} onChange={(event) => onWhatsappChange(event.target.value)} placeholder={copy.whatsappPlaceholder} aria-invalid={Boolean(errors.whatsapp)} />
          </BusinessField>
          <BusinessField id="phone" label="Telefone" error={errors.phone}>
            <Input id="phone" type="tel" value={phone} onChange={(event) => onPhoneChange(event.target.value)} placeholder={copy.phonePlaceholder} aria-invalid={Boolean(errors.phone)} />
          </BusinessField>
          <BusinessField id="email" label="E-mail" error={errors.email} wide>
            <Input id="email" type="email" value={email} onChange={(event) => onEmailChange(event.target.value)} placeholder={copy.emailPlaceholder} aria-invalid={Boolean(errors.email)} />
          </BusinessField>
        </div>
      </div>

      <div className="biz-group">
        <h3>Como você atende?</h3>
        <div className="biz-choices">
          {MODOS_ATENDIMENTO.map((modo) => {
            const checked = selectedModos.includes(modo.id);
            return (
              <label key={modo.id} className="biz-choice" data-checked={checked}>
                <Checkbox checked={checked} onCheckedChange={(nextChecked) => handleModoToggle(modo.id, Boolean(nextChecked))} />
                <span>
                  <strong>{modo.label}</strong>
                  <small>{modo.hint}</small>
                </span>
              </label>
            );
          })}
        </div>
      </div>

      <details className="bcr-more" id="horario_funcionamento" open={Boolean(errors.horario_funcionamento) || undefined}>
        <summary>Adicionar horário de funcionamento</summary>
        <OpeningHoursEditor hours={hours} onChange={onHoursChange} />
        {errors.horario_funcionamento ? <p className="biz-error" role="alert">{errors.horario_funcionamento}</p> : null}
      </details>
      {actions}
    </section>
  );
}
