import { useEffect, useMemo, useState } from "react";
import { ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { ConfirmActionDialog } from "@/shared/components/ConfirmActionDialog";
import {
  TRUST_ADMIN_ACTION_TYPES,
  TRUST_EVENT_STATUSES,
  TrustAdminService,
  TrustPolicyService,
  type TrustEvent,
  type TrustEventStatus,
} from "@/core/trust";
import { logger } from "@/shared/utils/logger";
import { type TrustContextFilter } from "./TrustEventsQueue.constants";
import { TrustEventQueueCard } from "./TrustEventQueueCard";
import { TrustEventsQueueBulkActions } from "./TrustEventsQueueBulkActions";
import { TrustEventsQueueFilters } from "./TrustEventsQueueFilters";
import { TrustEventsQueueSummary } from "./TrustEventsQueueSummary";
import { getRecordValue } from "@/shared/utils/recordLookup";
import {
  mergeTrustEventPages,
  nextTrustEventsCursor,
  resolveTrustEventsQueueState,
  TRUST_EVENTS_QUEUE_PAGE_SIZE,
  type TrustEventsQueueCursor,
} from "./trustEventsQueueState";

export interface TrustEventsQueueProps {
  initialContextFilter?: TrustContextFilter;
  lockContextFilter?: boolean;
  initialOnlyOpenEvents?: boolean;
  lockOnlyOpenEvents?: boolean;
  initialOnlyClassifiedCommentReports?: boolean;
  lockOnlyClassifiedCommentReports?: boolean;
  hideScoreSummary?: boolean;
}

function readResolutionNote(notes: Record<string, string>, eventId: string): string | null {
  return getRecordValue(notes, eventId)?.trim() || null;
}

export function TrustEventsQueue({
  initialContextFilter = "all",
  lockContextFilter = false,
  initialOnlyOpenEvents = true,
  lockOnlyOpenEvents = false,
  initialOnlyClassifiedCommentReports = false,
  lockOnlyClassifiedCommentReports = false,
  hideScoreSummary = false,
}: TrustEventsQueueProps = {}) {
  const [events, setEvents] = useState<TrustEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [cursor, setCursor] = useState<TrustEventsQueueCursor | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [resolutionNotes, setResolutionNotes] = useState<Record<string, string>>({});
  const [contextFilter, setContextFilter] = useState<TrustContextFilter>(initialContextFilter);
  const [selectedEventIds, setSelectedEventIds] = useState<string[]>([]);
  const [onlyOpenEvents, setOnlyOpenEvents] = useState(initialOnlyOpenEvents);
  const [onlyClassifiedCommentReports, setOnlyClassifiedCommentReports] = useState(
    initialOnlyClassifiedCommentReports,
  );
  const [bulkConfirmAction, setBulkConfirmAction] = useState<
    | null
    | {
        title: string;
        description: string;
        confirmLabel: string;
        run: () => Promise<void>;
      }
  >(null);

  const contextCounts = useMemo(() => {
    const counts: Record<TrustContextFilter, number> = {
      all: events.length,
      order: 0,
      ride: 0,
      delivery: 0,
      classified: 0,
      service: 0,
      community: 0,
    };
    for (const event of events) {
      switch (event.context_type) {
        case "order":
          counts.order += 1;
          break;
        case "ride":
          counts.ride += 1;
          break;
        case "delivery":
          counts.delivery += 1;
          break;
        case "classified":
          counts.classified += 1;
          break;
        case "service":
          counts.service += 1;
          break;
        case "community":
          counts.community += 1;
          break;
        default:
          break;
      }
    }
    return counts;
  }, [events]);

  const filteredEvents = useMemo(() => {
    const byContext =
      contextFilter === "all"
        ? events
        : events.filter((event) => event.context_type === contextFilter);

    const byStatus = !onlyOpenEvents
      ? byContext
      : byContext.filter(
          (event) =>
            event.status === TRUST_EVENT_STATUSES.ACTIVE ||
            event.status === TRUST_EVENT_STATUSES.UNDER_REVIEW,
        );

    if (!onlyClassifiedCommentReports) return byStatus;
    return byStatus.filter(
      (event) =>
        event.context_type === "classified" &&
        event.reason_code.startsWith("classified_comment_"),
    );
  }, [events, contextFilter, onlyOpenEvents, onlyClassifiedCommentReports]);
  const selectedSet = useMemo(() => new Set(selectedEventIds), [selectedEventIds]);
  const selectedEvents = useMemo(
    () => filteredEvents.filter((event) => selectedSet.has(event.id)),
    [filteredEvents, selectedSet],
  );
  const selectedClassifiedEvents = useMemo(
    () => selectedEvents.filter((event) => event.context_type === "classified"),
    [selectedEvents],
  );

  const decisions = useMemo(
    () => TrustPolicyService.buildProfileDecisions(filteredEvents),
    [filteredEvents],
  );
  const attentionDecisions = decisions.filter(
    (decision) => decision.risk_level !== "trusted",
  );
  const attentionQueue = attentionDecisions.slice(0, 8);

  const criticalClassifiedEvents = useMemo(
    () =>
      events.filter(
        (event) =>
          event.context_type === "classified" &&
          (event.severity === "high" || event.severity === "critical") &&
          event.status !== TRUST_EVENT_STATUSES.DISMISSED,
      ).length,
    [events],
  );

  const openClassifiedCommentReports = useMemo(
    () =>
      events.filter(
        (event) =>
          event.context_type === "classified" &&
          event.reason_code.startsWith("classified_comment_") &&
          (event.status === TRUST_EVENT_STATUSES.ACTIVE ||
            event.status === TRUST_EVENT_STATUSES.UNDER_REVIEW),
      ).length,
    [events],
  );

  async function loadEvents() {
    setLoading(true);
    try {
      const page = await TrustAdminService.listEvents({
        limit: TRUST_EVENTS_QUEUE_PAGE_SIZE,
      });
      setEvents(page);
      setCursor(nextTrustEventsCursor(page));
      setHasLoaded(true);
      setLoadError(false);
    } catch (error) {
      logger.error("[TrustEventsQueue] loadEvents", error as Error);
      setLoadError(true);
      toast.error("Erro ao carregar eventos de confianca.");
    } finally {
      setLoading(false);
    }
  }

  async function loadMoreEvents() {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await TrustAdminService.listEvents({
        limit: TRUST_EVENTS_QUEUE_PAGE_SIZE,
        cursor,
      });
      setEvents((current) => mergeTrustEventPages(current, page));
      setCursor(nextTrustEventsCursor(page));
      setLoadError(false);
    } catch (error) {
      logger.error("[TrustEventsQueue] loadMoreEvents", error as Error);
      setLoadError(true);
      toast.error("Erro ao carregar eventos mais antigos.");
    } finally {
      setLoadingMore(false);
    }
  }

  useEffect(() => {
    loadEvents();
  }, []);
  useEffect(() => {
    if (lockContextFilter) {
      setContextFilter(initialContextFilter);
    }
  }, [lockContextFilter, initialContextFilter]);
  useEffect(() => {
    if (lockOnlyOpenEvents) {
      setOnlyOpenEvents(initialOnlyOpenEvents);
    }
  }, [lockOnlyOpenEvents, initialOnlyOpenEvents]);
  useEffect(() => {
    if (lockOnlyClassifiedCommentReports) {
      setOnlyClassifiedCommentReports(initialOnlyClassifiedCommentReports);
    }
  }, [lockOnlyClassifiedCommentReports, initialOnlyClassifiedCommentReports]);
  useEffect(() => {
    setSelectedEventIds([]);
  }, [contextFilter, onlyOpenEvents, onlyClassifiedCommentReports]);

  async function review(eventId: string, status: TrustEventStatus) {
    setReviewingId(eventId);
    try {
      await TrustAdminService.reviewEvents({
        eventIds: [eventId],
        status,
        resolutionNotes: readResolutionNote(resolutionNotes, eventId),
      });
      toast.success("Evento atualizado.");
      await loadEvents();
    } catch (error) {
      logger.error("[TrustEventsQueue] review", error as Error, { eventId, status });
      toast.error("Nao foi possivel atualizar o evento.");
    } finally {
      setReviewingId(null);
    }
  }

  async function applyAction(
    event: TrustEvent,
    actionType: (typeof TRUST_ADMIN_ACTION_TYPES)[keyof typeof TRUST_ADMIN_ACTION_TYPES],
    durationDays?: number,
  ) {
    const note = readResolutionNote(resolutionNotes, event.id);
    const reason = note || `Acao administrativa por evento ${event.event_type}`;

    setReviewingId(event.id);
    try {
      await TrustAdminService.applyAction({
        eventIds: [event.id],
        actionType,
        reason,
        notes: note,
        durationDays,
      });
      toast.success("Acao administrativa aplicada.");
      await loadEvents();
    } catch (error) {
      logger.error("[TrustEventsQueue] applyAction", error as Error, {
        eventId: event.id,
        actionType,
      });
      toast.error("Nao foi possivel aplicar a acao administrativa.");
    } finally {
      setReviewingId(null);
    }
  }

  function toggleSelection(eventId: string) {
    setSelectedEventIds((current) =>
      current.includes(eventId)
        ? current.filter((id) => id !== eventId)
        : [...current, eventId],
    );
  }

  function toggleSelectAllFiltered() {
    const ids = filteredEvents.map((event) => event.id);
    const allSelected = ids.length > 0 && ids.every((id) => selectedSet.has(id));
    setSelectedEventIds(allSelected ? [] : ids);
  }

  async function applyBulkReview(status: TrustEventStatus) {
    if (selectedEvents.length === 0) return;
    setReviewingId("bulk");
    try {
      await TrustAdminService.reviewEvents({
        eventIds: selectedEvents.map((event) => event.id),
        status,
        resolutionNotes: "Atualizacao em lote de moderacao.",
      });
      setSelectedEventIds([]);
      await loadEvents();
      toast.success("Atualizacao em lote concluida.");
    } catch (error) {
      logger.error("[TrustEventsQueue] applyBulkReview", error as Error, { status });
      toast.error("Nao foi possivel concluir a atualizacao em lote.");
    } finally {
      setReviewingId(null);
    }
  }

  async function applyBulkAdminAction(
    actionType: (typeof TRUST_ADMIN_ACTION_TYPES)[keyof typeof TRUST_ADMIN_ACTION_TYPES],
    durationDays?: number,
  ) {
    if (selectedEvents.length === 0) return;
    setReviewingId("bulk");
    try {
      await TrustAdminService.applyAction({
        eventIds: selectedEvents.map((event) => event.id),
        actionType,
        reason: `Acao administrativa em lote (${actionType})`,
        notes: "Acao aplicada pela fila administrativa de Trust.",
        durationDays,
      });
      setSelectedEventIds([]);
      await loadEvents();
      toast.success("Acao administrativa em lote concluida.");
    } catch (error) {
      logger.error("[TrustEventsQueue] applyBulkAdminAction", error as Error, {
        actionType,
      });
      toast.error("Nao foi possivel concluir a acao administrativa em lote.");
    } finally {
      setReviewingId(null);
    }
  }

  function confirmBulkAction(input: {
    title: string;
    description: string;
    confirmLabel: string;
    run: () => Promise<void>;
  }) {
    setBulkConfirmAction(input);
  }

  const loadState = resolveTrustEventsQueueState({
    hasLoaded,
    loading,
    loadError,
  });

  if (loadState === "loading") {
    return <div className="p-8 text-center text-muted-foreground">Carregando eventos...</div>;
  }

  if (loadState === "error") {
    return (
      <Card>
        <CardContent className="space-y-3 py-8 text-center">
          <p className="text-destructive">
            Nao foi possivel ler a fila de confianca. Isso nao significa que
            ela esteja vazia.
          </p>
          <Button type="button" variant="outline" onClick={() => void loadEvents()}>
            Tentar novamente
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {!hideScoreSummary && (
        <TrustEventsQueueSummary
          attentionTotal={attentionDecisions.length}
          attentionQueue={attentionQueue}
        />
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-amber-600" />
            Fila de confianca operacional ({filteredEvents.length}{cursor ? "+" : ""} carregados)
          </CardTitle>
        </CardHeader>
        <CardContent>
          {selectedEvents.length > 0 && (
            <TrustEventsQueueBulkActions
              selectedEventsCount={selectedEvents.length}
              selectedClassifiedEventsCount={selectedClassifiedEvents.length}
              reviewingId={reviewingId}
              onBulkReview={applyBulkReview}
              onBulkAdminAction={applyBulkAdminAction}
              onConfirmBulkAction={confirmBulkAction}
            />
          )}

          <TrustEventsQueueFilters
            contextCounts={contextCounts}
            contextFilter={contextFilter}
            lockContextFilter={lockContextFilter}
            onlyOpenEvents={onlyOpenEvents}
            lockOnlyOpenEvents={lockOnlyOpenEvents}
            onlyClassifiedCommentReports={onlyClassifiedCommentReports}
            lockOnlyClassifiedCommentReports={lockOnlyClassifiedCommentReports}
            criticalClassifiedEvents={criticalClassifiedEvents}
            openClassifiedCommentReports={openClassifiedCommentReports}
            selectedEventsCount={selectedEvents.length}
            filteredEventsCount={filteredEvents.length}
            onContextFilterChange={setContextFilter}
            onOnlyOpenEventsChange={setOnlyOpenEvents}
            onOnlyClassifiedCommentReportsChange={setOnlyClassifiedCommentReports}
            onToggleSelectAllFiltered={toggleSelectAllFiltered}
          />

          {loadState === "stale" && (
            <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-destructive">
              <span>
                A ultima leitura falhou; a lista abaixo pode estar
                desatualizada.
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void loadEvents()}
              >
                Tentar novamente
              </Button>
            </div>
          )}

          {filteredEvents.length === 0 ? (
            <p className="py-8 text-center text-muted-foreground">
              {cursor
                ? "Nenhum evento carregado para o filtro selecionado; eventos mais antigos ainda nao foram carregados."
                : "Nenhum evento de confianca para o filtro selecionado."}
            </p>
          ) : (
            <div className="space-y-4">
              {filteredEvents.map((event) => (
                <TrustEventQueueCard
                  key={event.id}
                  event={event}
                  selected={selectedSet.has(event.id)}
                  resolutionNote={getRecordValue(resolutionNotes, event.id) ?? ""}
                  disabled={reviewingId === event.id}
                  onToggleSelection={toggleSelection}
                  onResolutionNoteChange={(eventId, value) =>
                    setResolutionNotes((current) => ({
                      ...current,
                      [eventId]: value,
                    }))
                  }
                  onReview={review}
                  onApplyAction={applyAction}
                />
              ))}
            </div>
          )}

          {cursor && (
            <div className="mt-4 space-y-2 text-center">
              <p className="text-xs text-muted-foreground">
                Contagens e filtros valem sobre os {events.length} eventos
                carregados; ha eventos mais antigos nao carregados.
              </p>
              <Button
                type="button"
                variant="outline"
                disabled={loadingMore}
                onClick={() => void loadMoreEvents()}
              >
                {loadingMore ? "Carregando..." : "Carregar eventos mais antigos"}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
      <ConfirmActionDialog
        open={Boolean(bulkConfirmAction)}
        onOpenChange={(open) => {
          if (!open && reviewingId !== "bulk") setBulkConfirmAction(null);
        }}
        title={bulkConfirmAction?.title ?? "Confirmar acao"}
        description={bulkConfirmAction?.description ?? "Deseja continuar?"}
        confirmLabel={bulkConfirmAction?.confirmLabel ?? "Confirmar"}
        onConfirm={() => {
          if (!bulkConfirmAction) return;
          void bulkConfirmAction.run().finally(() => {
            setBulkConfirmAction(null);
          });
        }}
        disabled={reviewingId === "bulk"}
      />
    </div>
  );
}
