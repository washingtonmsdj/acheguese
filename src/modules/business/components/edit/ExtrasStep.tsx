import type { ReactNode } from "react";
import { ImagePlus } from "lucide-react";
import { Input } from "@/shared/components/ui/input";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { PAYMENT_METHODS } from "@/core/business/constants";
import { BusinessField } from "@/modules/business/components/BusinessField";
import { getBusinessCreateFieldCopy } from "@/modules/business/components/create/businessCreateCopy";

const FORMAS_PAGAMENTO = PAYMENT_METHODS.map(({ label }) => label);

interface ExtrasStepProps {
  category?: string;
  capaPreview: string | null;
  capaRef: React.RefObject<HTMLInputElement>;
  onCapaChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  uploading?: boolean;
  website: string;
  onWebsiteChange: (value: string) => void;
  instagram: string;
  onInstagramChange: (value: string) => void;
  facebook: string;
  onFacebookChange: (value: string) => void;
  selectedPagamentos: string[];
  onPagamentosChange: (pagamentos: string[]) => void;
  especialidades: string;
  onEspecialidadesChange: (value: string) => void;
  onEspecialidadesBlur: () => void;
  facilidades: string;
  onFacilidadesChange: (value: string) => void;
  onFacilidadesBlur: () => void;
  saving: boolean;
  errors?: Record<string, string>;
  onBack: () => void;
  onSave: () => void;
  /** Entra antes dos botões: a área de cobertura. */
  children?: ReactNode;
}

export function ExtrasStep({
  category,
  capaPreview,
  capaRef,
  onCapaChange,
  uploading = false,
  website,
  onWebsiteChange,
  instagram,
  onInstagramChange,
  facebook,
  onFacebookChange,
  selectedPagamentos,
  onPagamentosChange,
  especialidades,
  onEspecialidadesChange,
  onEspecialidadesBlur,
  facilidades,
  onFacilidadesChange,
  onFacilidadesBlur,
  saving,
  errors = {},
  onBack,
  onSave,
  children,
}: ExtrasStepProps) {
  const copy = getBusinessCreateFieldCopy(category);

  return (
    <section className="biz-section">
      <header>
        <h2>Apresentação e detalhes</h2>
        <p>O que deixa sua página com a sua cara.</p>
      </header>

      <div className="biz-group">
        <div className="biz-picture" data-shape="wide">
          <span className="biz-picture__frame" data-shape="wide">
            {capaPreview ? <img src={capaPreview} alt="Capa atual" /> : <ImagePlus aria-hidden="true" />}
          </span>
          <div className="grid justify-items-start gap-1">
            <strong className="font-medium">Foto de capa</strong>
            <p className="biz-hint">Imagem deitada, até 5 MB. Uma foto real do lugar funciona melhor.</p>
            <input ref={capaRef} type="file" accept="image/*" className="hidden" onChange={onCapaChange} />
            <button
              type="button"
              className="biz-link"
              onClick={() => capaRef.current?.click()}
              disabled={uploading}
            >
              {uploading ? "Enviando…" : capaPreview ? "Trocar capa" : "Adicionar capa"}
            </button>
          </div>
        </div>
      </div>

      <div className="biz-group">
        <h3>Onde mais te encontram</h3>
        <div className="biz-fields" data-columns="2">
          <BusinessField id="instagram" label="Instagram" error={errors.instagram}>
            <Input id="instagram" aria-invalid={Boolean(errors.instagram)} placeholder={copy.instagramPlaceholder} value={instagram} onChange={(e) => onInstagramChange(e.target.value)} />
          </BusinessField>
          <BusinessField id="facebook" label="Facebook" error={errors.facebook}>
            <Input id="facebook" aria-invalid={Boolean(errors.facebook)} placeholder={copy.facebookPlaceholder} value={facebook} onChange={(e) => onFacebookChange(e.target.value)} />
          </BusinessField>
          <BusinessField id="website" label="Site" error={errors.website} wide>
            <Input id="website" aria-invalid={Boolean(errors.website)} type="url" inputMode="url" placeholder={copy.websitePlaceholder} value={website} onChange={(e) => onWebsiteChange(e.target.value)} />
          </BusinessField>
        </div>
      </div>

      <div className="biz-group">
        <h3>Como você recebe?</h3>
        <div className="biz-choices">
          {FORMAS_PAGAMENTO.map((forma) => {
            const checked = selectedPagamentos.includes(forma);
            return (
              <label key={forma} className="biz-choice" data-checked={checked}>
                <Checkbox
                  id={forma}
                  checked={checked}
                  onCheckedChange={(nextChecked) => {
                    if (nextChecked) {
                      onPagamentosChange(Array.from(new Set([...selectedPagamentos, forma])));
                    } else {
                      onPagamentosChange(selectedPagamentos.filter((f) => f !== forma));
                    }
                  }}
                />
                <strong>{forma}</strong>
              </label>
            );
          })}
        </div>
        {errors.formas_pagamento ? <p className="biz-error" role="alert">{errors.formas_pagamento}</p> : null}
      </div>

      <div className="biz-group">
        <div className="biz-fields" data-columns="2">
          <BusinessField id="especialidades" label="Especialidades" hint="Separe por vírgula." error={errors.especialidades}>
            <Input id="especialidades" value={especialidades} onChange={(e) => onEspecialidadesChange(e.target.value)} onBlur={onEspecialidadesBlur} placeholder={copy.specialtiesPlaceholder} />
          </BusinessField>
          <BusinessField id="facilidades" label="No local" hint="Por exemplo: estacionamento, acessibilidade, Wi-Fi." error={errors.facilidades}>
            <Input id="facilidades" value={facilidades} onChange={(e) => onFacilidadesChange(e.target.value)} onBlur={onFacilidadesBlur} placeholder={copy.facilitiesPlaceholder} />
          </BusinessField>
        </div>
      </div>

      {children}

      <div className="biz-actions">
        <button type="button" className="biz-button" data-quiet onClick={onBack}>Voltar</button>
        <button type="button" className="biz-button" onClick={onSave} disabled={saving}>
          {saving ? "Salvando…" : "Salvar alterações"}
        </button>
      </div>
    </section>
  );
}
