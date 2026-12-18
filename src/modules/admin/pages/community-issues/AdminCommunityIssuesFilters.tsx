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
import {
  ISSUE_CATEGORY_LABELS,
  ISSUE_PRIORITY_LABELS,
  ISSUE_STATUS_LABELS,
} from "@/core/community-issues/config/issueConfig";
import type {
  IssueCategory,
  IssuePriority,
  IssueStatus,
} from "@/core/community-issues/domain/types";
import {
  ALL_MODERATION_FILTER_VALUE,
  hasActiveModerationFilters,
  resolveModerationFilterValue,
} from "../moderationFilters.model";

interface AdminCommunityIssuesFiltersProps {
  search: string;
  statusFilter: IssueStatus | "";
  categoryFilter: IssueCategory | "";
  priorityFilter: IssuePriority | "";
  onSearchChange: (value: string) => void;
  onStatusFilterChange: (value: IssueStatus | "") => void;
  onCategoryFilterChange: (value: IssueCategory | "") => void;
  onPriorityFilterChange: (value: IssuePriority | "") => void;
}

export function AdminCommunityIssuesFilters({
  search,
  statusFilter,
  categoryFilter,
  priorityFilter,
  onSearchChange,
  onStatusFilterChange,
  onCategoryFilterChange,
  onPriorityFilterChange,
}: AdminCommunityIssuesFiltersProps) {
  const hasActiveFilters = hasActiveModerationFilters(search, [
    statusFilter,
    categoryFilter,
    priorityFilter,
  ]);

  const clearFilters = () => {
    onSearchChange("");
    onStatusFilterChange("");
    onCategoryFilterChange("");
    onPriorityFilterChange("");
  };

  return (
    <Card>
      <CardContent className="pt-6">
        <div className="flex flex-col gap-4 md:flex-row md:flex-wrap">
          <div className="flex-1">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label="Buscar issues"
                placeholder="Buscar por título, descrição ou bairro..."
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
                Object.keys(ISSUE_STATUS_LABELS),
              );
              if (resolved !== null) {
                onStatusFilterChange(resolved as IssueStatus | "");
              }
            }}
          >
            <SelectTrigger aria-label="Filtrar por status" className="w-[180px]">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_MODERATION_FILTER_VALUE}>Todos</SelectItem>
              {Object.entries(ISSUE_STATUS_LABELS).map(([key, label]) => (
                <SelectItem key={key} value={key}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={categoryFilter || ALL_MODERATION_FILTER_VALUE}
            onValueChange={(value) => {
              const resolved = resolveModerationFilterValue(
                value,
                Object.keys(ISSUE_CATEGORY_LABELS),
              );
              if (resolved !== null) {
                onCategoryFilterChange(resolved as IssueCategory | "");
              }
            }}
          >
            <SelectTrigger aria-label="Filtrar por categoria" className="w-[220px]">
              <SelectValue placeholder="Categoria" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_MODERATION_FILTER_VALUE}>Todas</SelectItem>
              {Object.entries(ISSUE_CATEGORY_LABELS).map(([key, label]) => (
                <SelectItem key={key} value={key}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={priorityFilter || ALL_MODERATION_FILTER_VALUE}
            onValueChange={(value) => {
              const resolved = resolveModerationFilterValue(
                value,
                Object.keys(ISSUE_PRIORITY_LABELS),
              );
              if (resolved !== null) {
                onPriorityFilterChange(resolved as IssuePriority | "");
              }
            }}
          >
            <SelectTrigger aria-label="Filtrar por prioridade" className="w-[180px]">
              <SelectValue placeholder="Prioridade" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_MODERATION_FILTER_VALUE}>Todas</SelectItem>
              {Object.entries(ISSUE_PRIORITY_LABELS).map(([key, label]) => (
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
