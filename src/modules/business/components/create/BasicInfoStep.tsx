import { Input } from "@/shared/components/ui/input";
import { Textarea } from "@/shared/components/ui/textarea";
import { BusinessCategoryPicker } from "@/modules/business/components/BusinessCategoryPicker";
import { BusinessField } from "@/modules/business/components/BusinessField";
import { getBusinessCreateFieldCopy } from "./businessCreateCopy";

interface BasicInfoStepProps {
  contextTitle?: string;
  contextDescription?: string;
  categoryLocked?: boolean;
  categoryLockedHelp?: string;
  nameLabel?: string;
  namePlaceholder?: string;
  descriptionPlaceholder?: string;
  name: string;
  category: string;
  description: string;
  errors: Record<string, string>;
  onNameChange: (value: string) => void;
  onCategoryChange: (value: string) => void;
  onDescriptionChange: (value: string) => void;
}

export function BasicInfoStep({
  contextTitle = "O que é o seu negócio?",
  contextDescription = "Três respostas e a gente segue.",
  categoryLocked = false,
  categoryLockedHelp,
  nameLabel = "Nome da empresa",
  namePlaceholder,
  descriptionPlaceholder,
  name,
  category,
  description,
  errors,
  onNameChange,
  onCategoryChange,
  onDescriptionChange,
}: BasicInfoStepProps) {
  const copy = getBusinessCreateFieldCopy(category);

  return (
    <section className="biz-section">
      <header>
        <h2>{contextTitle}</h2>
        <p>{contextDescription}</p>
      </header>

      <div className="biz-group">
        <BusinessField id="name" label={nameLabel} required error={errors.name}>
          <Input
            id="name"
            data-testid="business-create-name"
            value={name}
            onChange={(event) => onNameChange(event.target.value)}
            placeholder={namePlaceholder || copy.namePlaceholder}
            maxLength={100}
            autoComplete="organization"
            aria-invalid={Boolean(errors.name)}
          />
        </BusinessField>

        <BusinessCategoryPicker
          value={category}
          onChange={onCategoryChange}
          disabled={categoryLocked}
          hint={categoryLocked ? categoryLockedHelp : undefined}
          error={errors.category}
        />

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
            onChange={(event) => onDescriptionChange(event.target.value)}
            placeholder={descriptionPlaceholder || copy.descriptionPlaceholder}
            maxLength={1000}
            rows={4}
            aria-invalid={Boolean(errors.description)}
          />
        </BusinessField>
      </div>
    </section>
  );
}
