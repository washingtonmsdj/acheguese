import type { ReactNode } from "react";
import { ImagePlus } from "lucide-react";
import { Input } from "@/shared/components/ui/input";
import { Textarea } from "@/shared/components/ui/textarea";
import { BusinessCategoryPicker } from "@/modules/business/components/BusinessCategoryPicker";
import { BusinessField } from "@/modules/business/components/BusinessField";
import { getBusinessCreateFieldCopy } from "@/modules/business/components/create/businessCreateCopy";

interface BasicInfoStepProps {
  name: string;
  onNameChange: (value: string) => void;
  description: string;
  onDescriptionChange: (value: string) => void;
  category: string;
  onCategoryChange: (value: string) => void;
  logoPreview: string | null;
  logoRef: React.RefObject<HTMLInputElement>;
  onLogoChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  uploading?: boolean;
  errors: Record<string, string>;
  onCancel: () => void;
  onNext: () => void;
  /** Entra antes dos botões: o link da página. */
  children?: ReactNode;
}

export function BasicInfoStep({
  name,
  onNameChange,
  description,
  onDescriptionChange,
  category,
  onCategoryChange,
  logoPreview,
  logoRef,
  onLogoChange,
  uploading = false,
  errors,
  onCancel,
  onNext,
  children,
}: BasicInfoStepProps) {
  const copy = getBusinessCreateFieldCopy(category);

  return (
    <section className="biz-section">
      <header>
        <h2>Identidade da empresa</h2>
        <p>Como as pessoas reconhecem o seu negócio.</p>
      </header>

      <div className="biz-group">
        <div className="biz-picture">
          <span className="biz-picture__frame">
            {logoPreview ? <img src={logoPreview} alt="Logo atual" /> : <ImagePlus aria-hidden="true" />}
          </span>
          <div className="grid justify-items-start gap-1.5">
            <strong className="font-medium">Logo</strong>
            <p className="biz-hint">Imagem quadrada, até 5 MB.</p>
            <input ref={logoRef} type="file" accept="image/*" className="hidden" onChange={onLogoChange} />
            <button
              type="button"
              className="biz-link"
              onClick={() => logoRef.current?.click()}
              disabled={uploading}
            >
              {uploading ? "Enviando…" : logoPreview ? "Trocar logo" : "Adicionar logo"}
            </button>
          </div>
        </div>

        <BusinessField id="name" label="Nome da empresa" required error={errors.name}>
          <Input
            id="name"
            value={name}
            onChange={(e) => onNameChange(e.target.value)}
            placeholder={copy.namePlaceholder}
            maxLength={100}
            aria-invalid={Boolean(errors.name)}
          />
        </BusinessField>

        <BusinessCategoryPicker value={category} onChange={onCategoryChange} error={errors.category} />

        <BusinessField
          id="description"
          label="Descrição"
          required
          aside={`${description.length}/1000`}
          hint="Escreva pelo menos 10 letras."
          error={errors.description}
        >
          <Textarea
            id="description"
            value={description}
            onChange={(e) => onDescriptionChange(e.target.value)}
            placeholder={copy.descriptionPlaceholder}
            maxLength={1000}
            rows={5}
            aria-invalid={Boolean(errors.description)}
          />
        </BusinessField>
      </div>

      {children}

      <div className="biz-actions">
        <button type="button" className="biz-button" data-quiet onClick={onCancel}>Cancelar</button>
        <button type="button" className="biz-button" onClick={onNext}>Próximo</button>
      </div>
    </section>
  );
}
