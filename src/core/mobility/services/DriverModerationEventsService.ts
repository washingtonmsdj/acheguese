import { supabase } from "@/integrations/supabase";
import { profileService } from "@/core/profiles/services/ProfileService";
import type { Json } from "@/shared/types/mobility.generated";
import {
  DRIVER_MODERATION_DECISION_ACTIONS,
  resolveDriverModerationEvents,
  resolveModerationAdminNames,
  type DriverModerationAction,
  type DriverModerationEvent,
} from "@/core/mobility/services/driverModerationEvent";

export type { DriverModerationAction, DriverModerationEvent };

const MODERATION_EVENTS_PAGE_SIZE = 1000;

type RpcError = { message?: string | null; code?: string | null } | null;
type RpcResult<T> = { data: T | null; error: RpcError };
type DriverModerationRpcClient = {
  rpc<T = unknown>(
    functionName: string,
    args: Record<string, unknown>,
  ): Promise<RpcResult<T>>;
};

const driverModerationRpc = supabase as unknown as DriverModerationRpcClient;

export interface CreateDriverModerationEventInput {
  driverProfileId: string;
  action: DriverModerationAction;
  reason?: string;
  metadata?: Record<string, unknown>;
}

// Id em branco nao e "sem historico" nem decisao sem motorista:
// rejeita antes de consultar/gravar (onda 295A). Id valido e
// normalizado (trim) para a consulta/RPC e para a barreira.
function requireDriverProfileId(driverProfileId: string): string {
  const normalized = driverProfileId.trim();
  if (!normalized) {
    throw new Error(
      "DriverModerationEventsService: driverProfileId obrigatorio",
    );
  }
  return normalized;
}

async function hydrateAdminNames(
  events: DriverModerationEvent[],
): Promise<DriverModerationEvent[]> {
  const adminProfileIds = Array.from(
    new Set(
      events
        .map((event) => event.admin_profile_id)
        .filter((id): id is string => typeof id === "string" && id.length > 0),
    ),
  );

  // Sem admin identificado nao ha nome a afirmar: admin_name fica
  // ausente (desconhecido), nunca um rotulo inventado.
  if (adminProfileIds.length === 0) return events;

  // Erro de leitura propaga (getProfilesByIds ja lanca): afirmar
  // "Admin" esconderia a falha e atribuiria a decisao a um autor
  // generico que nao foi comprovado.
  const adminMap = resolveModerationAdminNames(
    await profileService.getProfilesByIds(adminProfileIds),
    adminProfileIds,
  );

  return events.map((event) => ({
    ...event,
    admin_name: event.admin_profile_id
      ? adminMap.get(event.admin_profile_id)
      : undefined,
  }));
}

const MODERATION_ERROR_MESSAGES: Record<string, string> = {
  driver_documents_not_verified:
    "Documentos do motorista ainda não foram verificados. Aprove a verificação de documento antes de aprovar o cadastro.",
  driver_identity_invalid:
    "Dados de identidade do motorista inválidos ou vencidos. Corrija o cadastro antes de aprovar.",
  driver_moderation_reason_required:
    "Informe o motivo da decisão.",
};

function moderationErrorMessage(error: RpcError): string {
  const raw = error?.message || "Failed to append driver moderation event";
  for (const [code, message] of Object.entries(MODERATION_ERROR_MESSAGES)) {
    if (raw.includes(code)) return message;
  }
  return raw;
}

export class DriverModerationEventsService {
  static async createEvent(input: CreateDriverModerationEventInput): Promise<void> {
    const driverProfileId = requireDriverProfileId(input.driverProfileId);
    // Motivo normalizado; em branco vira null para a RPC decidir
    // (driver_moderation_reason_required), nao um motivo vazio gravado.
    const trimmedReason = input.reason?.trim();
    const reason = trimmedReason ? trimmedReason : null;
    const { error } = await driverModerationRpc.rpc(
      "append_driver_moderation_event",
      {
        p_driver_profile_id: driverProfileId,
        p_action: input.action,
        p_reason: reason,
        p_metadata: (input.metadata ?? {}) as Json,
      },
    );

    if (error) {
      throw new Error(moderationErrorMessage(error));
    }
  }

  static async listLatestDecisionsByDriverProfiles(
    driverProfileIds: string[],
  ): Promise<Map<string, DriverModerationEvent>> {
    if (driverProfileIds.length === 0) return new Map();

    // Pagina ate esgotar: uma consulta unica e cortada pelo
    // PostgREST em 1000 linhas e a decisao vigente de um
    // motorista cuja ultima decisao e antiga cairia fora da
    // janela — o painel leria "sem decisao" em vez da decisao
    // real (familia das ondas admin 18/19/21).
    const latest = new Map<string, DriverModerationEvent>();
    for (let from = 0; ; from += MODERATION_EVENTS_PAGE_SIZE) {
      const { data, error } = await supabase
        .from("driver_moderation_events")
        .select("id, driver_profile_id, admin_profile_id, action, reason, metadata, created_at")
        .in("driver_profile_id", driverProfileIds)
        .in("action", ["approved", "rejected"])
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, from + MODERATION_EVENTS_PAGE_SIZE - 1);

      if (error) throw error;
      if (!data) {
        throw new Error(
          "DriverModerationEventsService.listLatestDecisionsByDriverProfiles: payload nulo sem erro",
        );
      }

      // Barreira onda45: so decisao provada (approved/rejected) do
      // motorista pedido nasce — acao vazada/suja nao vira "rejected"
      // no consumidor. A paginacao mede a pagina crua, nao a filtrada,
      // senao linha descartada encerraria a busca antes da decisao antiga.
      const rawPage = data ?? [];
      const page = resolveDriverModerationEvents(
        rawPage,
        driverProfileIds,
        DRIVER_MODERATION_DECISION_ACTIONS,
      );
      for (const event of page) {
        if (!latest.has(event.driver_profile_id)) {
          latest.set(event.driver_profile_id, event);
        }
      }
      if (rawPage.length < MODERATION_EVENTS_PAGE_SIZE) break;
    }
    return latest;
  }

  static async listByDriverProfile(driverProfileId: string): Promise<DriverModerationEvent[]> {
    const normalizedDriverProfileId = requireDriverProfileId(driverProfileId);
    // Pagina ate esgotar (mesmo contrato de
    // listLatestDecisionsByDriverProfiles): consulta unica e
    // cortada pelo PostgREST em 1000 linhas e o historico de
    // suspensao perderia eventos em silencio. Erro em qualquer
    // pagina lanca — lista vazia afirmaria "sem historico" sem
    // comprovacao (inclusive tabela ausente: sem legado, falha
    // de schema e erro, nao vazio). Payload null sem erro idem.
    const events: DriverModerationEvent[] = [];
    for (let from = 0; ; from += MODERATION_EVENTS_PAGE_SIZE) {
      const { data, error } = await supabase
        .from("driver_moderation_events")
        .select("id, driver_profile_id, admin_profile_id, action, reason, metadata, created_at")
        .eq("driver_profile_id", normalizedDriverProfileId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, from + MODERATION_EVENTS_PAGE_SIZE - 1);

      if (error) throw error;
      if (!data) {
        throw new Error(
          "DriverModerationEventsService.listByDriverProfile: payload nulo sem erro",
        );
      }

      // Mesma barreira onda45 da listagem de decisoes: so evento
      // provado do motorista pedido entra, sem cast integral da
      // pagina crua. A paginacao mede a pagina crua, nao a filtrada,
      // senao linha descartada encerraria a busca antes do historico
      // antigo.
      const rawPage = data ?? [];
      events.push(
        ...resolveDriverModerationEvents(rawPage, [normalizedDriverProfileId]),
      );
      if (rawPage.length < MODERATION_EVENTS_PAGE_SIZE) break;
    }

    return hydrateAdminNames(events);
  }
}
