import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (path: string) => readFileSync(resolve(root, path), "utf8");
const exists = (path: string) => existsSync(resolve(root, path));

describe("community Events canonical owner", () => {
  it("keeps retired Events namespaces absent", () => {
    expect(exists("src/features")).toBe(false);
    expect(exists("src/features/events")).toBe(false);
    expect(exists("src/core/verticals/events")).toBe(false);
    expect(exists("src/shared/components/eventos")).toBe(false);
    expect(exists("src/modules/community-events/components/EventTicketManager.tsx")).toBe(false);
    expect(exists("src/modules/community-events/components/EventsGlobalSidebar.tsx")).toBe(false);
    expect(exists("src/modules/community-events/components/EventReminders.tsx")).toBe(false);
  });

  it("keeps Events implementation under community-events", () => {
    for (const path of [
      "src/modules/community-events/index.ts",
      "src/modules/community-events/pages/EventsListPage.tsx",
      "src/modules/community-events/pages/EventDetailPage.tsx",
      "src/modules/community-events/types/index.ts",
      "src/core/community-events/index.ts",
      "src/core/community-events/types.ts",
      "src/core/community-events/services/EventReadService.ts",
      "src/core/community-events/services/EventMutationService.ts",
      "src/core/community-events/services/EventRuntimeService.ts",
      "src/core/community-events/services/EventEngagementService.ts",
      "src/core/community-events/services/EventLinkEligibilityService.ts",
      "src/core/community-events/routes/eventPublicRoutes.ts",
    ]) {
      expect(exists(path), path).toBe(true);
    }
  });

  it("preserves Events ownership while the legacy /eventos route stays unmounted", () => {
    const activeLazy = read("src/app/routes/activeLazyImports.ts");
    const appRoutes = read("src/app/routes/sections/AppLayoutRoutes.tsx");

    expect(exists("src/modules/community-events/pages/EventsListPage.tsx")).toBe(true);
    expect(activeLazy).not.toContain("EventsListPage");
    expect(appRoutes).not.toContain('path="/eventos"');
    expect(appRoutes).not.toContain("@/features/events");
  });

  it("keeps active Events registry status without legacy deploy placeholders", () => {
    const deployGuard = read("tools/release/verify-deploy-ready.mjs");
    const registry = read("src/shared/config/productModuleRegistry.ts");

    expect(registry).toContain('events: { status: "active" }');
    expect(deployGuard).not.toContain(
      "collectRuntimeSourceFiles('src/modules/community-events')",
    );
    expect(deployGuard).not.toContain("eventPlaceholderPattern");
    expect(deployGuard).not.toContain("placeholders operacionais em eventos");
  });

  it("removes the completed legacy migration allowance", () => {
    const validator = read("tools/architecture/validate-community-transversal-boundaries.ts");

    expect(validator).not.toContain("LEGACY_TRANSVERSAL_MIGRATION_ROOTS");
    expect(validator).not.toContain('"src/features/events"');
  });

  it("keeps engagement persistence only on the canonical core owner", () => {
    const canonical = read(
      "src/core/community-events/services/EventEngagementService.ts",
    );

    expect(canonical).toContain('from "@/integrations/supabase"');
    expect(canonical).toContain("export class EventEngagementService");
    expect(
      exists("src/modules/community-events/services/EventEngagementService.ts"),
    ).toBe(false);
  });
  it("keeps event participation mutations server-owned", () => {
    const mutationService = read(
      "src/core/community-events/services/EventMutationService.ts",
    );
    const migration = read("supabase/migrations/20260905150847_revoke_direct_event_participant_mutations_g6.sql");

    expect(mutationService).toContain('invokeEventRpc<Partial<EventJoinResult>>("joinEvent"');
    expect(mutationService).toContain('invokeEventRpc<Partial<EventLeaveResult>>("leaveEvent"');
    expect(mutationService).toContain('invokeEventRpc<Partial<EventCheckInResult>>("checkInEvent"');
    expect(mutationService).not.toMatch(/\.from\("event_participants"\)[\s\S]{0,240}\.(?:insert|update|delete)\(/);
    expect(migration).toContain("REVOKE INSERT, UPDATE, DELETE");
    expect(migration).toContain("ON TABLE public.event_participants");
    expect(migration).toContain("FROM authenticated");
  });
  it("retires the unused event_favorites table after saved-entity migration", () => {
    const engagement = read(
      "src/core/community-events/services/EventEngagementService.ts",
    );
    const generatedTypes = read("src/integrations/supabase/types.generated.ts");
    const migration = read("supabase/migrations/20260905151306_drop_unused_event_favorites_g6.sql");
    const savedItemsMigration = read(
      "supabase/migrations/20260920095040_create_event_saved_items_ssot.sql",
    );
    const savedEntityService = read(
      "src/core/engagement/services/ProfileSavedEntityService.ts",
    );

    expect(engagement).toContain("ProfileSavedEntityService");
    expect(engagement).not.toContain("event_favorites");
    expect(savedEntityService).toContain('tableName: "event_saved_items"');
    expect(savedEntityService).not.toContain('tableName: "event_favorites"');
    expect(generatedTypes).not.toContain("event_favorites: {");
    expect(generatedTypes).toContain("event_saved_items: {");
    expect(migration).toContain("DROP TABLE public.event_favorites RESTRICT");
    expect(savedItemsMigration).toContain("CREATE TABLE IF NOT EXISTS public.event_saved_items");
    expect(savedItemsMigration).toContain("ENABLE ROW LEVEL SECURITY");
    expect(savedItemsMigration).toContain("FORCE ROW LEVEL SECURITY");
  });

  it("does not advertise persistent event reminders without a delivery authority", () => {
    const engagement = read(
      "src/core/community-events/services/EventEngagementService.ts",
    );
    const detail = read("src/modules/community-events/pages/EventDetailPage.tsx");
    const publicApi = read("src/core/community-events/index.ts");

    expect(engagement).not.toContain("event_reminders");
    expect(engagement).not.toContain("EVENT_REMINDER_TIMES");
    expect(engagement).not.toContain("getReminderTimes");
    expect(engagement).not.toContain("saveReminderTimes");
    expect(detail).not.toContain("EventReminders");
    expect(publicApi).not.toContain("EventReminderTime");
    expect(publicApi).not.toContain("EVENT_REMINDER_TIMES");
  });


  it("aligns event review UI with the hardened helpfulness authority", () => {
    const reviews = read(
      "src/modules/community-events/components/EventReviews.tsx",
    );

    expect(reviews).toContain(
      "reviewerProfileId === review.reviewerProfileId",
    );
    expect(reviews).not.toContain("<Flag");
    expect(reviews).not.toContain(">Reportar<");
  });


  it("protects server-owned event state from organizer REST tampering", () => {
    const migration = read(
      "supabase/migrations/20260906061022_guard_event_server_owned_state_g6.sql",
    );
    const eventTypes = read("src/core/community-events/types.ts");
    const adminService = read("src/core/admin/services/AdminEventsService.ts");

    expect(migration).toContain("event_current_participants_server_owned");
    expect(migration).toContain("event_organizer_server_owned");
    expect(migration).toContain("event_status_server_owned");
    expect(migration).toContain(
      "CHECK (current_participants >= 0)",
    );
    expect(migration).toContain(
      "current_participants <= max_participants",
    );
    expect(eventTypes).toContain(
      "export type UpdateEventInput = Partial<CreateEventInput>",
    );
    expect(eventTypes).not.toMatch(
      /interface CreateEventInput[\s\S]*?current_participants:/,
    );
    expect(adminService).toContain("current_participants,");
    expect(adminService).toContain('update({ status: "cancelled" })');
    expect(adminService).toContain('update({ status: "completed" })');
  });


  it("keeps active-event freshness inside the Events owner", () => {
    const freshness = read("src/core/community-events/eventFreshness.ts");
    const readService = read(
      "src/core/community-events/services/EventReadService.ts",
    );
    const linkEligibility = read(
      "src/core/community-events/services/EventLinkEligibilityService.ts",
    );

    expect(freshness).toContain("isEventCurrentOrFuture");
    expect(freshness).toContain("derivePublicEventPhase");
    // Janela temporal (predicado + cláusulas da query) vive só no SSOT;
    // o read service apenas aplica as cláusulas geradas.
    expect(freshness).toContain("buildActiveEventFreshnessClauses");
    expect(freshness).toContain("end_date.gte");
    expect(readService).toContain("applyActiveStatusFreshness");
    expect(readService).toContain("buildActiveEventFreshnessClauses");
    expect(linkEligibility).toContain("getPublicEventByIdStrict(eventId)");
  });



  it("keeps paused Events out of the active MVP Map owner", () => {
    const map = read("src/core/maps/pages/MapaPageV4.tsx");

    expect(map).not.toContain("makeEventsFetcher");
    expect(map).not.toContain("eventsReadService");
    expect(map).not.toContain("eventPublicRoutes");
    expect(map).not.toContain("map_layer_key: 'events'");
  });



  it("keeps public event detail and favorites freshness-aware", () => {
    const readService = read(
      "src/core/community-events/services/EventReadService.ts",
    );
    const runtime = read(
      "src/core/community-events/services/EventRuntimeService.ts",
    );
    const detail = read(
      "src/modules/community-events/pages/EventDetailPage.tsx",
    );
    const favorites = read(
      "src/modules/community-events/pages/EventsFavoritesPage.tsx",
    );
    const calendar = read(
      "src/modules/community-events/components/EventCalendar.tsx",
    );

    expect(readService).toContain("getPublicEventById");
    expect(readService).toContain("isEventCurrentOrFuture(event)");
    expect(runtime).toContain("getPublicEventById");
    expect(detail).toContain(
      "eventRuntimeService.getPublicEventByIdStrict(eventId)",
    );
    // Favoritos leem o evento salvo e particionam ativo/encerrado em vez de
    // esconder encerrados atras do filtro publico de frescor.
    expect(favorites).toContain("eventRuntimeService.getEventByIdStrict(eventId)");
    expect(favorites).toContain("partitionFavoriteEvents(favoriteEvents)");
    expect(calendar).toContain("Nenhum evento publicado neste período");
  });

  it("does not collapse public list read failures into a truthful empty state", () => {
    const readService = read(
      "src/core/community-events/services/EventReadService.ts",
    );
    const runtime = read(
      "src/core/community-events/services/EventRuntimeService.ts",
    );
    const listPage = read(
      "src/modules/community-events/pages/EventsListPage.tsx",
    );
    const results = read(
      "src/modules/community-events/pages/EventsListResults.tsx",
    );

    const detailPage = read(
      "src/modules/community-events/pages/EventDetailPage.tsx",
    );

    expect(readService).toContain("async getEventsStrict");
    expect(readService).toContain("return await this.getEventsStrict(filters)");
    expect(readService).toContain("async getEventByIdStrict");
    expect(readService).toContain("async getPublicEventByIdStrict");
    expect(runtime).toContain("async getEventsStrict");
    expect(runtime).toContain("async getPublicEventByIdStrict");
    expect(listPage).toContain("eventRuntimeService.getEventsStrict");
    expect(listPage).toContain("isError: isEventsError");
    expect(listPage).toContain("refetch: refetchEvents");
    expect(results).toContain("isError ? (");
    expect(results).toContain("Não foi possível carregar os eventos");
    expect(results).toContain("Tentar novamente");
    expect(results).toContain("No momento não há eventos publicados nesta região");
    expect(listPage).toContain('isEventsError ? "—" : stats.total');
    expect(listPage).toContain('isEventsError ? "—" : stats.upcoming');
    expect(listPage).toContain('isEventsError ? "—" : stats.participants');
    expect(results.indexOf("isError ? (")).toBeLessThan(
      results.indexOf("events.length === 0 ? ("),
    );
    expect(detailPage).toContain("eventRuntimeService.getPublicEventByIdStrict");
    expect(detailPage).toContain("isError: isEventError");
    expect(detailPage).toContain("refetch: refetchEvent");
    expect(detailPage).toContain("Não foi possível carregar este evento");
    expect(detailPage.indexOf("if (isEventError)")).toBeLessThan(
      detailPage.indexOf("if (!event)"),
    );
  });


});
