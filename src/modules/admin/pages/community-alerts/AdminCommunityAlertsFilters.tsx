import { Search, X } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { ALERT_CATEGORY_LABELS } from "@/core/community/alerts/config/alertConfig";
import type {
  AlertCategory,
  AlertStatus,
} from "@/core/community/alerts/domain/types";
import {
  ALERT_STATUS_FILTER_OPTIONS,
  ALL_MODERATION_FILTER_VALUE,
  hasActiveModerationFilters,
  resolveModerationFilterValue,
} from "../moderationFilters.model";

interface AdminCommunityAlertsFiltersProps {
  search: string;
  statusFilter: AlertStatus | "";
  categoryFilter: AlertCategory | "";
  onSearchChange: (value: string) => void;
  onStatusFilterChange: (value: AlertStatus | "") => void;
  onCategoryFilterChange: (value: AlertCategory | "") => void;
}

export function AdminCommunityAlertsFilters({
  search,
  statusFilter,
  categoryFilter,
  onSearchChange,
  onStatusFilterChange,
  onCategoryFilterChange,
}: AdminCommunityAlertsFiltersProps) {
  const hasActiveFilters = hasActiveModerationFilters(search, [
    statusFilter,
    categoryFilter,
  ]);

  const clearFilters = () => {
    onSearchChange("");
    onStatusFilterChange("");
    onCategoryFilterChange("");
  };

  return (
    <Card>
      <CardContent className="pt-6">
        <div className="flex flex-col gap-4 md:flex-row md:flex-wrap">
          <div className="flex-1">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label="Buscar alertas"
                placeholder="Buscar por descrição ou bairro..."
                value={search}
                onChange={(event) => onSearchChange(event.target.value)}
                className="pl-10"
              />
            </div>
          </div>

          <Select
            value={statusFilter || ALL_MODERATION_FILTER_VALUE}
            onValueChange={(value) => {
              const resolved = resolveModerationFilterValue(
                value,
                ALERT_STATUS_FILTER_OPTIONS.map((option) => option.value),
              );
              if (resolved !== null) {
                onStatusFilterChange(resolved as AlertStatus | "");
              }
            }}
          >
            <SelectTrigger aria-label="Filtrar por status" className="w-[180px]">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_MODERATION_FILTER_VALUE}>Todos</SelectItem>
              {ALERT_STATUS_FILTER_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={categoryFilter || ALL_MODERATION_FILTER_VALUE}
            onValueChange={(value) => {
              const resolved = resolveModerationFilterValue(
                value,
                Object.keys(ALERT_CATEGORY_LABELS),
              );
              if (resolved !== null) {
                onCategoryFilterChange(resolved as AlertCategory | "");
              }
            }}
          >
            <SelectTrigger aria-label="Filtrar por categoria" className="w-[220px]">
              <SelectValue placeholder="Categoria" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_MODERATION_FILTER_VALUE}>Todas</SelectItem>
              {Object.entries(ALERT_CATEGORY_LABELS).map(([key, label]) => (
                <SelectItem key={key} value={key}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {hasActiveFilters ? (
            <Button type="button" variant="outline" onClick={clearFilters}>
              <X className="mr-2 h-4 w-4" />
              Limpar filtros
            </Button>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
