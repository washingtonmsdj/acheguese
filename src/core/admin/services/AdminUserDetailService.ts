import { supabase } from "@/integrations/supabase";
import { profileService } from "@/core/profiles/services/ProfileService";
import {
  ADMIN_USER_REPORT_STATUS,
  type AdminUserReportStatus,
} from "@/core/admin/config/user-report-status";
import {
  AdminDriverDetailReadService,
  type AdminDriverDetail,
} from "@/core/admin/services/AdminDriverDetailReadService";
import { DriverModerationEventsService } from "@/core/mobility/services/runtime";
import {
  normalizeReportSeverity,
  normalizeReportStatus,
} from "@/core/mobility/services/rideReport";

export interface UserReport {
  id: string;
  title: string;
  description: string;
  severity: "low" | "medium" | "high" | "critical";
  status: AdminUserReportStatus;
  /** null quando o perfil denunciante não resolve — nunca nome inventado. */
  reporter_name: string | null;
  created_at: string;
}

export interface AdminSuspensionHistory {
  id: string;
  user_id: string;
  reason: string;
  suspended_at: string;
  suspended_until: string;
  suspended_by: string;
  suspended_by_name: string;
  lifted_at: string | null;
  lifted_by: string | null;
  is_active: boolean;
}

export interface AdminModerationProfileSnapshot {
  id: string;
  user_id: string;
  profile_type: string | null;
  is_suspended?: boolean | null;
  suspended_until?: string | null;
  suspension_reason?: string | null;
  suspended_at?: string | null;
  updated_at?: string | null;
}

type RideReportRow = {
  id: string;
  title: string | null;
  description: string | null;
  severity: string | null;
  status: string | null;
  created_at: string | null;
  reported_at: string | null;
  reporter_profile_id: string | null;
};

const REPORTS_PAGE_SIZE = 1000;

type ReportRowsQuery = PromiseLike<{
  data: RideReportRow[] | null;
  error: unknown;
}> & {
  range(from: number, to: number): ReportRowsQuery;
};

// Onda 19: pagina com `.range()` ate esgotar cada consulta de
// denuncias — sem o teto silencioso de 1000 linhas por consulta
// do PostgREST. Onda 289A: erro em qualquer pagina/consulta
// LANCA (erro != "sem denuncias"): a tela de detalhe alimenta
// score de risco a partir destas listas, entao lista vazia por
// falha de leitura afirmava risco baixo sem prova. Tabela
// ausente idem — ride_reports e obrigatoria (AdminOperacoes),
// nao opcional. Nada de lista parcial disfarcada de completa.
async function fetchAllRideReportRows(
  buildQuery: () => ReportRowsQuery,
): Promise<RideReportRow[]> {
  const rows: RideReportRow[] = [];
  let from = 0;

  for (;;) {
    const { data, error } = await buildQuery().range(
      from,
      from + REPORTS_PAGE_SIZE - 1,
    );
    if (error) throw error;
    if (!Array.isArray(data)) {
      throw new Error("ride_reports: leitura sem payload (data null sem erro)");
    }
    if (data.length > REPORTS_PAGE_SIZE) {
      throw new Error("ride_reports: pagina maior que o comandado");
    }

    rows.push(...data);
    if (data.length < REPORTS_PAGE_SIZE) return rows;
    from += REPORTS_PAGE_SIZE;
  }
}

function assertReportRows(rows: RideReportRow[], label: string): void {
  const seen = new Set<string>();
  for (const row of rows) {
    if (!row || typeof row.id !== "string" || row.id.trim() === "") {
      throw new Error(`ride_reports (${label}): linha sem id valido`);
    }
    if (seen.has(row.id)) {
      throw new Error(`ride_reports (${label}): denuncia duplicada ${row.id}`);
    }
    seen.add(row.id);
    const when = row.reported_at || row.created_at;
    if (!when || Number.isNaN(new Date(when).getTime())) {
      throw new Error(`ride_reports (${label}): denuncia ${row.id} sem data valida`);
    }
  }
}

// Onda 325A (residual da 314A): severidade/status fora do contrato
// de ride_reports nao viram medium/pending inventados — denuncia
// critica suja nao pode ser rebaixada nem encerrada reabrir na fila.
// O SSOT rideReport prova os enums (null = fora do contrato) e aqui
// null e erro de leitura. under_review e o unico status do banco
// com rotulo proprio no admin (investigating).
function parseSeverity(row: RideReportRow): UserReport["severity"] {
  const severity = normalizeReportSeverity(row.severity);
  if (!severity) {
    throw new Error(
      `AdminUserDetailService: ride report ${row.id} has invalid severity`,
    );
  }
  return severity;
}

function parseStatus(row: RideReportRow): UserReport["status"] {
  const status = normalizeReportStatus(row.status);
  if (!status) {
    throw new Error(
      `AdminUserDetailService: ride report ${row.id} has invalid status`,
    );
  }
  return status === "under_review"
    ? ADMIN_USER_REPORT_STATUS.INVESTIGATING
    : status;
}

function toUserReport(row: RideReportRow, namesByProfileId: Map<string, string>): UserReport {
  return {
    id: row.id,
    title: row.title || "Report",
    description: row.description || "",
    severity: parseSeverity(row),
    status: parseStatus(row),
    reporter_name: row.reporter_profile_id
      ? (namesByProfileId.get(row.reporter_profile_id) ?? null)
      : null,
    created_at: (row.reported_at || row.created_at) as string,
  };
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value === value.trim();
}

function isValidDateString(value: unknown): value is string {
  return isNonEmptyString(value) && !Number.isNaN(Date.parse(value));
}

export class AdminUserDetailService {
  static async loadModerationContext(
    profile: AdminModerationProfileSnapshot,
  ): Promise<{
    driverData: AdminDriverDetail | null;
    suspensionHistory: AdminSuspensionHistory[];
  }> {
    // Onda 315A: o historico e derivado por pareamento
    // suspensao -> reativacao. Antes cada evento virava uma
    // "suspensao" (a reativacao duplicava a entrada e inflava a
    // contagem), a mesma reativacao fechava todas as suspensoes
    // anteriores e varias podiam ficar "ativas" ao mesmo tempo.
    // Perfil atualmente suspenso sem suspensao aberta nos eventos
    // (suspensao generica) aparecia como tudo removido.
    if (
      !profile ||
      typeof profile !== "object" ||
      !isNonEmptyString(profile.id) ||
      !isNonEmptyString(profile.user_id) ||
      (profile.is_suspended != null && typeof profile.is_suspended !== "boolean") ||
      (profile.suspended_until != null && !isValidDateString(profile.suspended_until))
    ) {
      throw new Error("Invalid admin moderation profile snapshot");
    }

    const isDriver = profile.profile_type === "driver";

    const [driverData, moderationEvents] = await Promise.all([
      isDriver ? AdminDriverDetailReadService.get(profile.id) : Promise.resolve(null),
      isDriver
        ? DriverModerationEventsService.listByDriverProfile(profile.id)
        : Promise.resolve([]),
    ]);

    if (driverData != null && driverData.profile_id !== profile.id) {
      throw new Error("Admin driver detail ack target mismatch");
    }
    if (!Array.isArray(moderationEvents)) {
      throw new Error("Invalid driver moderation events response");
    }

    const timeline = moderationEvents.filter(
      (event) => event?.action === "suspended" || event?.action === "reactivated",
    );

    const seenEventIds = new Set<string>();
    for (const event of timeline) {
      if (
        !isNonEmptyString(event.id) ||
        seenEventIds.has(event.id) ||
        event.driver_profile_id !== profile.id ||
        !isValidDateString(event.created_at) ||
        (event.reason != null && typeof event.reason !== "string") ||
        (event.admin_profile_id != null && typeof event.admin_profile_id !== "string") ||
        (event.admin_name != null && typeof event.admin_name !== "string")
      ) {
        throw new Error("Invalid driver moderation event ack");
      }
      seenEventIds.add(event.id);
    }

    const chronological = [...timeline].sort((a, b) => {
      const byTime = Date.parse(a.created_at) - Date.parse(b.created_at);
      return byTime !== 0 ? byTime : a.id.localeCompare(b.id);
    });

    const history: AdminSuspensionHistory[] = [];
    const openSuspensions: AdminSuspensionHistory[] = [];

    for (const event of chronological) {
      if (event.action === "reactivated") {
        const open = openSuspensions.pop();
        if (!open) {
          // Reativacao sem suspensao registrada: historico
          // incompleto nao vira fila limpa nem suspensao inventada.
          throw new Error("Driver reactivation without a recorded suspension");
        }
        open.lifted_at = event.created_at;
        open.lifted_by = isNonEmptyString(event.admin_profile_id)
          ? event.admin_profile_id
          : null;
        continue;
      }

      const entry: AdminSuspensionHistory = {
        id: event.id,
        user_id: profile.user_id,
        reason: isNonEmptyString(event.reason) ? event.reason : "Suspensao aplicada",
        suspended_at: event.created_at,
        suspended_until: "",
        suspended_by: isNonEmptyString(event.admin_profile_id)
          ? event.admin_profile_id
          : "admin",
        suspended_by_name: isNonEmptyString(event.admin_name)
          ? event.admin_name
          : "Administrador",
        lifted_at: null,
        lifted_by: null,
        is_active: false,
      };
      history.push(entry);
      openSuspensions.push(entry);
    }

    if (profile.is_suspended) {
      const current = openSuspensions[openSuspensions.length - 1];
      if (current) {
        current.is_active = true;
        current.suspended_until = profile.suspended_until ?? "";
      } else {
        const suspendedAt = isValidDateString(profile.suspended_at)
          ? profile.suspended_at
          : isValidDateString(profile.updated_at)
            ? profile.updated_at
            : null;
        if (!suspendedAt) {
          throw new Error("Suspended profile without a suspension timestamp");
        }
        history.push({
          id: `${profile.id}-active-suspension`,
          user_id: profile.user_id,
          reason: isNonEmptyString(profile.suspension_reason)
            ? profile.suspension_reason
            : "Suspensao ativa",
          suspended_at: suspendedAt,
          suspended_until: profile.suspended_until ?? "",
          suspended_by: "admin",
          suspended_by_name: "Administrador",
          lifted_at: null,
          lifted_by: null,
          is_active: true,
        });
      }
    }

    history.sort(
      (a, b) => Date.parse(b.suspended_at) - Date.parse(a.suspended_at),
    );

    return { driverData, suspensionHistory: history };
  }

  static async loadRideReports(userId: string): Promise<{
    reportsMade: UserReport[];
    reportsReceived: UserReport[];
  }> {
    if (typeof userId !== "string" || userId.trim() === "") {
      throw new Error("loadRideReports: userId vazio");
    }
    const selectReportFields =
      "id, title, description, severity, status, created_at, reported_at, reporter_profile_id";

    const [reportsMadeResult, reportsReceivedAsPassengerResult, reportsReceivedAsDriverResult] =
      await Promise.all([
        fetchAllRideReportRows(
          () =>
            supabase
              .from("ride_reports")
              .select(selectReportFields)
              .eq("reporter_profile_id", userId)
              .order("reported_at", { ascending: false })
              .order("id", { ascending: false }) as unknown as ReportRowsQuery,
        ),
        fetchAllRideReportRows(
          () =>
            supabase
              .from("ride_reports")
              .select(`${selectReportFields}, ride_requests!inner(passenger_profile_id)`)
              .eq("ride_requests.passenger_profile_id", userId)
              .neq("reporter_profile_id", userId)
              .order("reported_at", { ascending: false })
              .order("id", { ascending: false }) as unknown as ReportRowsQuery,
        ),
        fetchAllRideReportRows(
          () =>
            supabase
              .from("ride_reports")
              .select(`${selectReportFields}, ride_requests!inner(driver_profile_id)`)
              .eq("ride_requests.driver_profile_id", userId)
              .neq("reporter_profile_id", userId)
              .order("reported_at", { ascending: false })
              .order("id", { ascending: false }) as unknown as ReportRowsQuery,
        ),
      ]);

    // Onda 314A: qualquer erro de leitura ja lancou em
    // fetchAllRideReportRows (inclusive tabela ausente — sem
    // legado, ausencia de tabela e erro real, nao "nenhum
    // report"). Aqui so conferimos o ack das linhas lidas.
    assertReportRows(reportsMadeResult, "feitos");
    assertReportRows(reportsReceivedAsPassengerResult, "recebidos-passageiro");
    assertReportRows(reportsReceivedAsDriverResult, "recebidos-motorista");

    const reportsMadeRows = reportsMadeResult;
    const receivedRowsMap = new Map<string, RideReportRow>();

    for (const row of reportsReceivedAsPassengerResult) {
      receivedRowsMap.set(row.id, row);
    }

    for (const row of reportsReceivedAsDriverResult) {
      receivedRowsMap.set(row.id, row);
    }

    const reportsReceivedRows = Array.from(receivedRowsMap.values());
    const reporterIds = Array.from(
      new Set(
        [...reportsMadeRows, ...reportsReceivedRows]
          .map((report) => report.reporter_profile_id)
          .filter((id): id is string => typeof id === "string" && id.length > 0),
      ),
    );

    const namesByProfileId = await this.loadReporterNames(reporterIds);

    return {
      reportsMade: reportsMadeRows
        .map((row) => toUserReport(row, namesByProfileId))
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()),
      reportsReceived: reportsReceivedRows
        .map((row) => toUserReport(row, namesByProfileId))
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()),
    };
  }

  private static async loadReporterNames(profileIds: string[]): Promise<Map<string, string>> {
    if (profileIds.length === 0) return new Map<string, string>();

    // Erro ao resolver nomes propaga: mapa vazio viraria
    // reporter_name inventado em toda denuncia da tela.
    const data = (await profileService.getAccessibleProfilesByIds(
      profileIds,
    )) as Array<{ id: string; name?: string | null }>;

    const requested = new Set(profileIds);
    const names = new Map<string, string>();
    for (const item of data ?? []) {
      if (item && requested.has(item.id) && typeof item.name === "string" && item.name.length > 0) {
        names.set(item.id, item.name);
      }
    }
    return names;
  }
}
