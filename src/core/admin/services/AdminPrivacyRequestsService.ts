import { invokeSupabaseBroker } from "@/core/infrastructure/edge-functions/edgeFunctionBroker";

const ADMIN_PRIVACY_RPC_FUNCTION = "admin-privacy-rpc";

type AdminPrivacyAction = "listRequests" | "getRequest" | "transitionRequest";

export type PrivacyRequestStatus =
  | "received"
  | "in_review"
  | "waiting_for_requester"
  | "completed"
  | "denied"
  | "cancelled";

export type PrivacyRequestType =
  | "access"
  | "correction"
  | "anonymization"
  | "portability"
  | "deletion"
  | "information"
  | "consent_revocation"
  | "automated_decision"
  | "violation_report"
  | "other";

export type PrivacyRequestEventType =
  | "submitted"
  | "status_changed"
  | "backfilled_snapshot";

export interface AdminPrivacyRequestSummary {
  id: string;
  request_type: PrivacyRequestType;
  status: PrivacyRequestStatus;
  submitted_at: string;
  updated_at: string;
  resolved_at: string | null;
  linked_user: boolean;
}

export interface AdminPrivacyRequestHistoryEvent {
  event_type: PrivacyRequestEventType;
  from_status: PrivacyRequestStatus | null;
  to_status: PrivacyRequestStatus;
  occurred_at: string;
}

export interface AdminPrivacyRequestDetail {
  id: string;
  user_id: string | null;
  requester_name: string;
  requester_email: string;
  request_type: PrivacyRequestType;
  subject: string;
  message: string;
  status: PrivacyRequestStatus;
  submitted_at: string;
  updated_at: string;
  resolved_at: string | null;
  history: AdminPrivacyRequestHistoryEvent[];
}

export interface AdminPrivacyRequestListInput {
  status?: PrivacyRequestStatus | null;
  requestType?: PrivacyRequestType | null;
  page?: number;
  pageSize?: number;
}

export interface AdminPrivacyRequestListResult {
  items: AdminPrivacyRequestSummary[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AdminPrivacyTransitionResult {
  id: string;
  status: PrivacyRequestStatus;
  updated_at: string;
  resolved_at: string | null;
}

const PRIVACY_STATUSES: ReadonlySet<string> = new Set([
  "received",
  "in_review",
  "waiting_for_requester",
  "completed",
  "denied",
  "cancelled",
]);
const PRIVACY_TYPES: ReadonlySet<string> = new Set([
  "access",
  "correction",
  "anonymization",
  "portability",
  "deletion",
  "information",
  "consent_revocation",
  "automated_decision",
  "violation_report",
  "other",
]);
const PRIVACY_EVENT_TYPES: ReadonlySet<string> = new Set([
  "submitted",
  "status_changed",
  "backfilled_snapshot",
]);

// Ack/resposta do broker nao e prova por si: sem conferir forma e identidade,
// payload malformado virava fila vazia na pagina e transicao de outro pedido
// (ou para outro status) virava toast de sucesso. Erro aqui = erro na tela.
function invalidResponse(): Error {
  return new Error("Resposta invalida da fila de privacidade.");
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function reqString(value: unknown): string {
  if (typeof value !== "string" || value.trim() === "") throw invalidResponse();
  return value;
}
function displayString(value: unknown): string {
  if (typeof value !== "string") throw invalidResponse();
  return value;
}
function optString(value: unknown): string | null {
  if (value === null) return null;
  return reqString(value);
}
function reqStatus(value: unknown): PrivacyRequestStatus {
  if (typeof value !== "string" || !PRIVACY_STATUSES.has(value)) throw invalidResponse();
  return value as PrivacyRequestStatus;
}
function reqType(value: unknown): PrivacyRequestType {
  if (typeof value !== "string" || !PRIVACY_TYPES.has(value)) throw invalidResponse();
  return value as PrivacyRequestType;
}
function reqRequestId(requestId: string): string {
  const id = typeof requestId === "string" ? requestId.trim() : "";
  if (!id) throw new Error("Solicitacao de privacidade invalida.");
  return id;
}

function parseSummary(value: unknown): AdminPrivacyRequestSummary {
  if (!isRecord(value) || typeof value.linked_user !== "boolean") throw invalidResponse();
  return {
    id: reqString(value.id),
    request_type: reqType(value.request_type),
    status: reqStatus(value.status),
    submitted_at: reqString(value.submitted_at),
    updated_at: reqString(value.updated_at),
    resolved_at: optString(value.resolved_at),
    linked_user: value.linked_user,
  };
}

async function invokeAdminPrivacy(
  action: AdminPrivacyAction,
  params: Record<string, unknown>,
): Promise<unknown> {
  return invokeSupabaseBroker<unknown, AdminPrivacyAction>({
    action,
    functionName: ADMIN_PRIVACY_RPC_FUNCTION,
    params,
    serviceName: "AdminPrivacyRequestsService",
  });
}

async function listRequests(
  input: AdminPrivacyRequestListInput = {},
): Promise<AdminPrivacyRequestListResult> {
  const page = input.page ?? 1;
  const pageSize = input.pageSize ?? 25;
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(pageSize) || pageSize < 1) {
    throw new Error("Paginacao invalida da fila de privacidade.");
  }
  if (input.status != null && !PRIVACY_STATUSES.has(input.status)) throw invalidResponse();
  if (input.requestType != null && !PRIVACY_TYPES.has(input.requestType)) throw invalidResponse();

  const raw = await invokeAdminPrivacy("listRequests", {
    status: input.status ?? null,
    requestType: input.requestType ?? null,
    page,
    pageSize,
  });
  if (!isRecord(raw) || !Array.isArray(raw.items)) throw invalidResponse();
  const items = raw.items.map(parseSummary);
  if (
    !Number.isSafeInteger(raw.total) ||
    (raw.total as number) < items.length ||
    raw.page !== page ||
    raw.pageSize !== pageSize ||
    items.length > pageSize ||
    new Set(items.map((item) => item.id)).size !== items.length
  ) {
    throw invalidResponse();
  }
  return { items, total: raw.total as number, page, pageSize };
}

async function getRequest(requestId: string): Promise<AdminPrivacyRequestDetail> {
  const id = reqRequestId(requestId);
  const raw = await invokeAdminPrivacy("getRequest", { requestId: id });
  if (!isRecord(raw) || raw.id !== id || !Array.isArray(raw.history)) throw invalidResponse();
  return {
    id,
    user_id: optString(raw.user_id),
    requester_name: displayString(raw.requester_name),
    requester_email: displayString(raw.requester_email),
    request_type: reqType(raw.request_type),
    subject: displayString(raw.subject),
    message: displayString(raw.message),
    status: reqStatus(raw.status),
    submitted_at: reqString(raw.submitted_at),
    updated_at: reqString(raw.updated_at),
    resolved_at: optString(raw.resolved_at),
    history: raw.history.map((event) => {
      if (!isRecord(event) || typeof event.event_type !== "string" || !PRIVACY_EVENT_TYPES.has(event.event_type)) {
        throw invalidResponse();
      }
      return {
        event_type: event.event_type as PrivacyRequestEventType,
        from_status: event.from_status === null ? null : reqStatus(event.from_status),
        to_status: reqStatus(event.to_status),
        occurred_at: reqString(event.occurred_at),
      };
    }),
  };
}

async function transitionRequest(
  requestId: string,
  nextStatus: Exclude<PrivacyRequestStatus, "received">,
): Promise<AdminPrivacyTransitionResult> {
  const id = reqRequestId(requestId);
  // "received" e o estado inicial, nunca destino de transicao: o tipo
  // ja exclui, mas chamada runtime (cast/JS) nao pode comandar o
  // retorno ao inicio da fila nem chegar ao broker.
  const commandedStatus: string = nextStatus;
  if (commandedStatus === "received" || !PRIVACY_STATUSES.has(commandedStatus)) {
    throw new Error("Transicao invalida da fila de privacidade.");
  }
  const raw = await invokeAdminPrivacy("transitionRequest", { requestId: id, nextStatus });
  // Sucesso so com ack do mesmo pedido e do status comandado.
  if (!isRecord(raw) || raw.id !== id || raw.status !== nextStatus) throw invalidResponse();
  return {
    id,
    status: nextStatus,
    updated_at: reqString(raw.updated_at),
    resolved_at: optString(raw.resolved_at),
  };
}

export const adminPrivacyRequestsService = {
  listRequests,
  getRequest,
  transitionRequest,
};

export type AdminPrivacyRequestsService = typeof adminPrivacyRequestsService;
