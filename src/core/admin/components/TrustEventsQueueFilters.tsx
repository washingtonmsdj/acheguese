import { CheckSquare, Filter, Square } from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Label } from "@/shared/components/ui/label";
import { Switch } from "@/shared/components/ui/switch";
import { getRecordValue } from "@/shared/utils/recordLookup";
import {
  CONTEXT_LABELS,
  type TrustContextFilter,
} from "./TrustEventsQueue.constants";
import {
  deriveSelectAllState,
  formatCount,
  isKnownContextFilter,
  validCount,
} from "./TrustEventsQueueFilters.model";

interface TrustEventsQueueFiltersProps {
  contextCounts: Record<TrustContextFilter, number>;
  contextFilter: TrustContextFilter;
  lockContextFilter: boolean;
  onlyOpenEvents: boolean;
  lockOnlyOpenEvents: boolean;
  onlyClassifiedCommentReports: boolean;
  lockOnlyClassifiedCommentReports: boolean;
  criticalClassifiedEvents: number;
  openClassifiedCommentReports: number;
  selectedEventsCount: number;
  filteredEventsCount: number;
  onContextFilterChange: (filter: TrustContextFilter) => void;
  onOnlyOpenEventsChange: (value: boolean) => void;
  onOnlyClassifiedCommentReportsChange: (value: boolean) => void;
  onToggleSelectAllFiltered: () => void;
}

export function TrustEventsQueueFilters({
  contextCounts,
  contextFilter,
  lockContextFilter,
  onlyOpenEvents,
  lockOnlyOpenEvents,
  onlyClassifiedCommentReports,
  lockOnlyClassifiedCommentReports,
  criticalClassifiedEvents,
  openClassifiedCommentReports,
  selectedEventsCount,
  filteredEventsCount,
  onContextFilterChange,
  onOnlyOpenEventsChange,
  onOnlyClassifiedCommentReportsChange,
  onToggleSelectAllFiltered,
}: TrustEventsQueueFiltersProps) {
  const critical = validCount(criticalClassifiedEvents);
  const openReports = validCount(openClassifiedCommentReports);
  const selectAll = deriveSelectAllState(
    selectedEventsCount,
    filteredEventsCount,
  );
  const knownContext = isKnownContextFilter(contextFilter);
  const contextLabel = knownContext
    ? (getRecordValue(CONTEXT_LABELS, contextFilter) ?? contextFilter)
    : null;

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <Badge variant={critical !== null && critical > 0 ? "destructive" : "outline"}>
        Classificados graves: {formatCount(criticalClassifiedEvents)}
      </Badge>
      <Badge
        variant={openReports !== null && openReports > 0 ? "secondary" : "outline"}
      >
        Denuncias de comentarios abertas:{" "}
        {formatCount(openClassifiedCommentReports)}
      </Badge>
      <div className="flex items-center gap-1 text-xs text-muted-foreground">
        <Filter className="h-3.5 w-3.5" />
        Filtrar contexto
      </div>
      {!knownContext && (
        <Badge variant="destructive" role="alert">
          Contexto desconhecido: {String(contextFilter)}
        </Badge>
      )}
      {lockContextFilter && knownContext && (
        <Badge variant="secondary">Contexto fixo: {contextLabel}</Badge>
      )}
      {!lockContextFilter &&
        Object.keys(CONTEXT_LABELS).map((key) => {
          const filter = key as TrustContextFilter;
          const label = getRecordValue(CONTEXT_LABELS, filter) ?? filter;
          const count = formatCount(getRecordValue(contextCounts, filter));
          return (
            <Button
              key={filter}
              type="button"
              size="sm"
              variant={contextFilter === filter ? "default" : "outline"}
              aria-pressed={contextFilter === filter}
              onClick={() => onContextFilterChange(filter)}
              className="h-8"
            >
              {label} ({count})
            </Button>
          );
        })}
      <Button
        type="button"
        size="sm"
        variant="outline"
        aria-pressed={selectAll.allSelected}
        disabled={selectAll.disabled}
        onClick={onToggleSelectAllFiltered}
        className="h-8"
      >
        {selectAll.allSelected ? (
          <CheckSquare className="mr-1 h-3.5 w-3.5" />
        ) : (
          <Square className="mr-1 h-3.5 w-3.5" />
        )}
        {selectAll.label}
      </Button>
      {selectAll.inconsistent && (
        <Badge variant="destructive" role="alert">
          Selecao inconsistente nesta leitura
        </Badge>
      )}
      {lockOnlyOpenEvents ? (
        <Badge variant="secondary" className="ml-auto">
          {onlyOpenEvents
            ? "Apenas pendentes (fixo)"
            : "Pendentes e encerrados (fixo)"}
        </Badge>
      ) : (
        <div className="ml-auto flex items-center gap-2 rounded-md border px-2 py-1">
          <Switch
            id="trust-queue-only-open"
            checked={onlyOpenEvents}
            onCheckedChange={onOnlyOpenEventsChange}
          />
          <Label htmlFor="trust-queue-only-open" className="text-xs text-muted-foreground">
            Apenas pendentes
          </Label>
        </div>
      )}
      {lockOnlyClassifiedCommentReports ? (
        <Badge variant="secondary">
          {onlyClassifiedCommentReports
            ? "Apenas denuncias de comentario (fixo)"
            : "Todos os motivos (fixo)"}
        </Badge>
      ) : (
        <div className="flex items-center gap-2 rounded-md border px-2 py-1">
          <Switch
            id="trust-queue-only-classified-comment-reports"
            checked={onlyClassifiedCommentReports}
            onCheckedChange={onOnlyClassifiedCommentReportsChange}
          />
          <Label
            htmlFor="trust-queue-only-classified-comment-reports"
            className="text-xs text-muted-foreground"
          >
            Apenas denuncias de comentario
          </Label>
        </div>
      )}
    </div>
  );
}
