/**
 * AdminMotoristasFiltersSection
 * 
 * Filtros e busca
 */

import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Search } from "lucide-react";
import { DRIVER_FILTER_LABELS } from "./types";
import type { AdminMotoristasFiltersSectionProps, FilterStatus } from "./types";

export function AdminMotoristasFiltersSection({
  filter,
  onFilterChange,
  search,
  onSearchChange,
}: AdminMotoristasFiltersSectionProps) {
  const filters = (Object.keys(DRIVER_FILTER_LABELS) as FilterStatus[]).map(
    (key) => ({ key, label: DRIVER_FILTER_LABELS[key] }),
  );

  return (
    <div className="flex flex-col sm:flex-row gap-3">
      <div className="flex gap-2">
        {filters.map((f) => (
          <Button
            key={f.key}
            variant={filter === f.key ? "default" : "outline"}
            size="sm"
            aria-pressed={filter === f.key}
            onClick={() => onFilterChange(f.key)}
          >
            {f.label}
          </Button>
        ))}
      </div>
      <div className="relative flex-1">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          aria-label="Buscar motorista por nome ou placa"
          placeholder="Buscar por nome ou placa..."
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          className="pl-9"
        />
      </div>
    </div>
  );
}
