/**
 * FacilitiesSelector
 * 
 * Seletor de facilidades oferecidas pela empresa.
 * Usa SSOT de @/core/business/constants
 */

import { Checkbox } from "@/shared/components/ui/checkbox";
import { cn } from "@/shared/utils/cn";
import {
  FACILITIES,
  normalizeFacilitySelection,
  toggleFacilitySelection,
} from "@/core/business/constants";

interface FacilitiesSelectorProps {
  selected: string[];
  onChange: (facilities: string[]) => void;
  className?: string;
}

export function FacilitiesSelector({
  selected,
  onChange,
  className,
}: FacilitiesSelectorProps) {
  // Selecao normalizada pela SSOT (onda32): rotulo/variante gravada
  // aparece marcada e o toggle nunca duplica id + rotulo.
  const normalizedSelected = normalizeFacilitySelection(selected);

  const handleToggle = (facilityId: string) => {
    onChange(toggleFacilitySelection(selected, facilityId));
  };

  return (
    <div className={cn("space-y-4", className)}>
      {/* Header */}
      <div>
        <h3 className="text-sm font-semibold text-foreground">Facilidades</h3>
        <p className="text-xs text-muted-foreground mt-0.5">
          Selecione as facilidades oferecidas pela empresa
        </p>
      </div>

      {/* Facilities grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {FACILITIES.map((facility) => {
          const Icon = facility.icon;
          const isSelected = normalizedSelected.includes(facility.id);

          return (
            <button
              key={facility.id}
              type="button"
              onClick={() => handleToggle(facility.id)}
              className={cn(
                "flex items-center gap-3 p-4 rounded-xl border-2 transition-all text-left",
                isSelected
                  ? "border-territory-brand bg-territory-brand/5"
                  : "border-territory-border hover:border-territory-brand/30 hover:bg-territory-raised"
              )}
            >
              <div
                className={cn(
                  "rounded-lg p-2",
                  isSelected ? "bg-territory-brand/10" : "bg-territory-raised"
                )}
              >
                <Icon className={cn("h-5 w-5", isSelected ? "text-territory-brand" : facility.color)} />
              </div>
              
              <div className="flex-1">
                <p className={cn(
                  "text-sm font-medium",
                  isSelected ? "text-territory-brand" : "text-foreground"
                )}>
                  {facility.label}
                </p>
              </div>

              <Checkbox checked={isSelected} />
            </button>
          );
        })}
      </div>

      {/* Summary */}
      {normalizedSelected.length > 0 && (
        <div className="bg-territory-brand/5 rounded-lg p-3 text-xs text-muted-foreground">
          <span className="font-semibold text-territory-brand">
            {normalizedSelected.length} {normalizedSelected.length === 1 ? "facilidade" : "facilidades"}
          </span>{" "}
          selecionada{normalizedSelected.length !== 1 ? "s" : ""}
        </div>
      )}
    </div>
  );
}
