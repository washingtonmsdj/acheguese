import { CATEGORY_CONFIGS } from "@/modules/business/config/categoryFilters";
import { getBusinessCategorySubject } from "@/shared/taxonomy/businessCategoryIdentity";
import "@/core/community-feed/styles/communityIdentity.css";
import "./BusinessCategoryPicker.css";

interface BusinessCategoryPickerProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  hint?: string;
  error?: string;
}

/** A categoria escolhida é também a cor da empresa em todo o site. */
export function BusinessCategoryPicker({
  value,
  onChange,
  disabled = false,
  hint = "Ela define a cor da sua empresa no mapa e nas listas.",
  error,
}: BusinessCategoryPickerProps) {
  return (
    <fieldset
      id="category"
      className="category-picker"
      data-testid="business-create-category"
      tabIndex={-1}
      disabled={disabled}
      aria-describedby="category-help"
    >
      <legend>
        Categoria<span className="text-destructive" aria-hidden="true"> *</span>
      </legend>
      <p id="category-help" className={error ? "biz-error" : "biz-hint"} role={error ? "alert" : undefined}>
        {error || hint}
      </p>
      <div className="category-picker__options">
        {Object.values(CATEGORY_CONFIGS).map(({ icon: Icon, ...option }) => (
          <label
            key={option.slug}
            className="community-type"
            data-subject={getBusinessCategorySubject(option.slug)}
          >
            <input
              type="radio"
              name="category"
              value={option.slug}
              checked={value === option.slug}
              onChange={() => onChange(option.slug)}
            />
            <Icon aria-hidden="true" />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
