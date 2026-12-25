import { Building2, Globe, Home, MapPin, Truck } from "lucide-react";
import { Link } from "react-router-dom";
import { Input } from "@/shared/components/ui/input";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { BusinessField } from "@/modules/business/components/BusinessField";

const MODOS_ATENDIMENTO = [
  { id: "presencial", label: "Presencial", icon: Building2 },
  { id: "delivery", label: "Delivery", icon: Truck },
  { id: "domicilio", label: "A domicílio", icon: Home },
  { id: "online", label: "Online", icon: Globe },
];

interface ContactStepProps {
  phone: string;
  onPhoneChange: (value: string) => void;
  whatsapp: string;
  onWhatsappChange: (value: string) => void;
  email: string;
  onEmailChange: (value: string) => void;
  address: string;
  onAddressChange: (value: string) => void;
  /** Tela do mapa, onde o ponto da empresa é ajustado. */
  locationHref: string;
  selectedModos: string[];
  onModosChange: (modos: string[]) => void;
  errors: Record<string, string>;
  onBack: () => void;
  onNext: () => void;
}

export function ContactStep({
  phone,
  onPhoneChange,
  whatsapp,
  onWhatsappChange,
  email,
  onEmailChange,
  address,
  onAddressChange,
  locationHref,
  selectedModos,
  onModosChange,
  errors,
  onBack,
  onNext,
}: ContactStepProps) {
  return (
    <section className="biz-section">
      <header>
        <h2>Contato e localização</h2>
        <p>Por onde o cliente fala com você e onde ele te encontra.</p>
      </header>

      <div className="biz-group">
        <div className="biz-fields" data-columns="2">
          <BusinessField id="whatsapp" label="WhatsApp" error={errors.whatsapp}>
            <Input
              id="whatsapp"
              type="tel"
              value={whatsapp}
              onChange={(e) => onWhatsappChange(e.target.value)}
              placeholder="(71) 99999-9999"
              aria-invalid={Boolean(errors.whatsapp)}
            />
          </BusinessField>
          <BusinessField id="phone" label="Telefone" error={errors.phone}>
            <Input
              id="phone"
              type="tel"
              value={phone}
              onChange={(e) => onPhoneChange(e.target.value)}
              placeholder="(71) 3333-3333"
              aria-invalid={Boolean(errors.phone)}
            />
          </BusinessField>
          <BusinessField id="email" label="E-mail" error={errors.email} wide>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => onEmailChange(e.target.value)}
              placeholder="contato@empresa.com.br"
              aria-invalid={Boolean(errors.email)}
            />
          </BusinessField>
        </div>
      </div>

      <div className="biz-group">
        <BusinessField id="address" label="Endereço" error={errors.address}>
          <Input
            id="address"
            value={address}
            onChange={(e) => onAddressChange(e.target.value)}
            placeholder="Rua, número, bairro"
            aria-invalid={Boolean(errors.address)}
          />
        </BusinessField>
        <p className="biz-hint">
          O ponto no mapa se ajusta em outra tela. Salve aqui antes de ir para lá.{" "}
          <Link to={locationHref} className="biz-link"><MapPin aria-hidden="true" /> Ajustar o ponto</Link>
        </p>
      </div>

      <div className="biz-group">
        <h3>Como você atende?</h3>
        <div className="biz-choices">
          {MODOS_ATENDIMENTO.map(({ icon: Icon, ...modo }) => {
            const checked = selectedModos.includes(modo.id);
            return (
              <label key={modo.id} className="biz-choice" data-checked={checked}>
                <Checkbox
                  checked={checked}
                  onCheckedChange={(nextChecked) => {
                    if (nextChecked) {
                      onModosChange(Array.from(new Set([...selectedModos, modo.id])));
                      return;
                    }
                    onModosChange(selectedModos.filter((m) => m !== modo.id));
                  }}
                />
                <Icon className="h-5 w-5 shrink-0 text-territory-brand" aria-hidden="true" />
                <strong>{modo.label}</strong>
              </label>
            );
          })}
        </div>
        {errors.modos_atendimento ? <p className="biz-error" role="alert">{errors.modos_atendimento}</p> : null}
      </div>

      <div className="biz-actions">
        <button type="button" className="biz-button" data-quiet onClick={onBack}>Voltar</button>
        <button type="button" className="biz-button" onClick={onNext}>Próximo</button>
      </div>
    </section>
  );
}
