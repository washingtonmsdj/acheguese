import { extractErrorMessage } from "@/shared/utils/friendlyError";
import {
  insertLooseRow,
  selectLooseRows,
  updateLooseRows,
} from "@/integrations/supabase";
import { invokeSupabaseBroker } from "@/core/infrastructure/edge-functions/edgeFunctionBroker";
import { PublicIdentityService } from "@/core/public-identity";
import type { AvailabilityResult } from "@/core/public-identity";
import { evaluateCommunicationChannelSlugSafety } from "@/core/public-identity/domain/communicationChannelSlugSafety";
import { SessionService } from "@/core/session/services/SessionService";
import type {
  ChannelStatus,
  CommunicationAuditEntry,
  CommunicationChannel,
  CommunicationChannelTerritory,
  CommunicationChannelRequest,
  RequestStatus,
} from "../types";
import { CommunicationTerritorialService } from "./CommunicationTerritorialService";
import { COMMUNICATION_REQUEST_STATUS } from "../constants/requestStatus";

const ADMIN_COMMUNICATION_RPC_FUNCTION = "admin-communication-rpc";
type AdminCommunicationAction = "approveRequest" | "rejectRequest";

function dbError(error: unknown, fallback: string): Error {
  if (error && typeof error === "object" && "message" in error) {
    return new Error(extractErrorMessage(error, fallback));
  }
  return new Error(fallback);
}

async function invokeAdminCommunicationRpc<T>(
  action: AdminCommunicationAction,
  params: Record<string, unknown>,
): Promise<T> {
  return invokeSupabaseBroker<T, AdminCommunicationAction>({
    action,
    functionName: ADMIN_COMMUNICATION_RPC_FUNCTION,
    noDataMessage: `Admin communication action ${action} returned no data`,
    params,
    serviceName: "AdminCommunicationTerritorialService",
  });
}

const EXHAUSTIVE_PAGE_SIZE = 1000;

async function selectRows<TRow>(
  tableName: string,
  options: Parameters<typeof selectLooseRows<Record<string, unknown>>>[1] = {},
): Promise<TRow[]> {
  // Leitura pontual com limit explicito (ex.: 1 linha) nao pagina.
  if (typeof options?.limit === "number") {
    const { data, error } = await selectLooseRows<Record<string, unknown>>(
      tableName,
      options,
    );
    if (error) throw dbError(error, `Query ${tableName} failed`);
    if (!data) throw new Error(`Query ${tableName} returned no data`);
    return data as TRow[];
  }

  // Listagem do painel e exaustiva: sem teto silencioso de 100/200 (nem o
  // teto de 1000 do PostgREST) escondendo solicitacoes/canais/auditoria.
  // Ordem estavel com desempate por id; erro ou payload nulo em qualquer
  // pagina rejeita — nunca vazio inventado nem parcial como real.
  const requestedOrders = options?.orderBy
    ? Array.isArray(options.orderBy)
      ? options.orderBy
      : [options.orderBy]
    : [];
  const orderBy = requestedOrders.some((order) => order.column === "id")
    ? requestedOrders
    : [...requestedOrders, { column: "id", ascending: true }];

  const rows: TRow[] = [];
  for (let from = 0; ; from += EXHAUSTIVE_PAGE_SIZE) {
    const { data, error } = await selectLooseRows<Record<string, unknown>>(
      tableName,
      {
        ...options,
        orderBy,
        range: { from, to: from + EXHAUSTIVE_PAGE_SIZE - 1 },
      },
    );
    if (error) throw dbError(error, `Query ${tableName} failed`);
    if (!data) throw new Error(`Query ${tableName} returned no data`);
    rows.push(...(data as TRow[]));
    if (data.length < EXHAUSTIVE_PAGE_SIZE) return rows;
  }
}

export class AdminCommunicationTerritorialService {
  private static ensureCommunicationSlugAvailable(
    availability: AvailabilityResult,
    fallbackSlug: string,
  ): void {
    if (availability.status === "available") return;

    if (availability.status === "taken") {
      throw new Error(
        availability.suggestion
          ? `Slug indisponivel. Sugestao: ${availability.suggestion}`
          : "Slug indisponivel para este canal.",
      );
    }

    if (availability.status === "reserved") {
      throw new Error("Slug reservado. Escolha outro identificador publico.");
    }

    if (availability.status === "invalid") {
      throw new Error(
        availability.message || `Slug invalido. Tente algo como: ${fallbackSlug}`,
      );
    }

    throw new Error("Nao foi possivel validar disponibilidade do slug do canal.");
  }

  private static async appendAudit(input: {
    channel_id?: string | null;
    request_id?: string | null;
    action_type: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    const actor = await SessionService.getCurrentUser();
    const { error } = await insertLooseRow("communication_channel_audit", {
      channel_id: input.channel_id ?? null,
      request_id: input.request_id ?? null,
      actor_user_id: actor?.id ?? null,
      action_type: input.action_type,
      metadata: input.metadata ?? {},
    });
    if (error) throw dbError(error, "Could not write communication audit entry");
  }

  static async listRequests(
    status: RequestStatus = COMMUNICATION_REQUEST_STATUS.PENDING,
  ): Promise<CommunicationChannelRequest[]> {
    return selectRows<CommunicationChannelRequest>("communication_channel_requests", {
      filters: [{ op: "eq", column: "status", value: status }],
      orderBy: { column: "created_at", ascending: false },
    });
  }

  static async approveRequest(
    requestId: string,
    payload: { slug?: string; legal_name?: string; admin_notes?: string } = {},
  ): Promise<{ channel_id: string; profile_id: string; slug: string }> {
    const requests = await selectRows<CommunicationChannelRequest>(
      "communication_channel_requests",
      {
        columns: "id, public_name",
        filters: [{ op: "eq", column: "id", value: requestId }],
        limit: 1,
      },
    );

    const request = requests[0];
    if (!request) {
      throw new Error("Solicitacao de canal nao encontrada.");
    }

    const hasManualSlug = typeof payload.slug === "string" && payload.slug.trim().length > 0;
    const normalizedManualSlug = hasManualSlug
      ? PublicIdentityService.normalize(payload.slug!.trim(), "communication_channel")
      : "";
    const baseSlug = PublicIdentityService.normalize(
      request.public_name,
      "communication_channel",
    );
    const slugCandidate = normalizedManualSlug || baseSlug;

    if (!slugCandidate) {
      throw new Error(
        "Nao foi possivel gerar identificador publico para o canal. Ajuste o nome publico.",
      );
    }

    const safety = evaluateCommunicationChannelSlugSafety({
      publicName: request.public_name,
      slug: slugCandidate,
    });
    if (safety.status === "review") {
      throw new Error(
        "Slug muito distante do nome publico do canal. Use um slug mais proximo para evitar fraude.",
      );
    }

    const availability = await PublicIdentityService.checkAvailability({
      identifier: slugCandidate,
      entityType: "communication_channel",
    });
    this.ensureCommunicationSlugAvailable(availability, baseSlug || "canal-local");

    const sanitizedPayload = {
      ...payload,
      slug: hasManualSlug ? normalizedManualSlug : undefined,
      legal_name: payload.legal_name?.trim() || undefined,
      admin_notes: payload.admin_notes?.trim() || undefined,
    };

    return invokeAdminCommunicationRpc("approveRequest", {
      requestId,
      payload: sanitizedPayload,
    });
  }

  static async rejectRequest(requestId: string, adminNotes: string): Promise<{ status: string }> {
    return invokeAdminCommunicationRpc("rejectRequest", {
      requestId,
      adminNotes,
    });
  }

  static async listChannels(): Promise<CommunicationChannel[]> {
    return selectRows<CommunicationChannel>("communication_channels", {
      orderBy: { column: "created_at", ascending: false },
    });
  }

  static async updateChannelStatus(channelId: string, status: ChannelStatus): Promise<void> {
    const { data, error } = await updateLooseRows(
      "communication_channels",
      { status, updated_at: new Date().toISOString() },
      [{ column: "id", value: channelId }],
    );
    if (error) throw dbError(error, "Could not update communication channel status");
    // 0 linhas afetadas nao e sucesso e nao grava auditoria falsa.
    if (!data?.length) {
      throw new Error("Canal de comunicacao nao encontrado para atualizar status.");
    }

    await this.appendAudit({
      channel_id: channelId,
      action_type: "channel_status_updated",
      metadata: { status },
    });
  }

  static async listAudit(channelId?: string): Promise<CommunicationAuditEntry[]> {
    return selectRows<CommunicationAuditEntry>("communication_channel_audit", {
      filters: channelId ? [{ op: "eq", column: "channel_id", value: channelId }] : [],
      orderBy: { column: "created_at", ascending: false },
    });
  }

  static async listChannelTerritories(channelId: string): Promise<CommunicationChannelTerritory[]> {
    return selectRows<CommunicationChannelTerritory>("communication_channel_territories", {
      filters: [{ op: "eq", column: "channel_id", value: channelId }],
    });
  }

  static async addTerritory(input: {
    channelId: string;
    locationId: string;
    territoryRole?: "primary" | "coverage" | "temporary";
    canPublish?: boolean;
    canAlert?: boolean;
    canPush?: boolean;
  }): Promise<void> {
    const now = new Date().toISOString();
    const actor = await SessionService.getCurrentUser();

    const { error } = await insertLooseRow("communication_channel_territories", {
      channel_id: input.channelId,
      location_id: input.locationId,
      territory_role: input.territoryRole ?? "coverage",
      can_publish: input.canPublish ?? true,
      can_alert: input.canAlert ?? false,
      can_push: input.canPush ?? false,
      approved_by_user_id: actor?.id ?? null,
      approved_at: now,
      created_at: now,
      updated_at: now,
    });
    if (error) throw dbError(error, "Could not add communication territory");

    await this.appendAudit({
      channel_id: input.channelId,
      action_type: "territory_added",
      metadata: {
        location_id: input.locationId,
        territory_role: input.territoryRole ?? "coverage",
        can_publish: input.canPublish ?? true,
        can_alert: input.canAlert ?? false,
        can_push: input.canPush ?? false,
      },
    });
  }

  static async updateTerritoryPermissions(input: {
    territoryId: string;
    channelId: string;
    can_publish?: boolean;
    can_alert?: boolean;
    can_push?: boolean;
    territory_role?: "primary" | "coverage" | "temporary";
  }): Promise<void> {
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof input.can_publish === "boolean") patch.can_publish = input.can_publish;
    if (typeof input.can_alert === "boolean") patch.can_alert = input.can_alert;
    if (typeof input.can_push === "boolean") patch.can_push = input.can_push;
    if (input.territory_role) patch.territory_role = input.territory_role;

    const { data, error } = await updateLooseRows(
      "communication_channel_territories",
      patch,
      [{ column: "id", value: input.territoryId }],
    );
    if (error) throw dbError(error, "Could not update communication territory permissions");
    if (!data?.length) {
      throw new Error("Territorio do canal nao encontrado para atualizar permissoes.");
    }

    await this.appendAudit({
      channel_id: input.channelId,
      action_type: "territory_permissions_updated",
      metadata: {
        territory_id: input.territoryId,
        can_publish: input.can_publish,
        can_alert: input.can_alert,
        can_push: input.can_push,
        territory_role: input.territory_role,
      },
    });
  }

  static listAuthorizedTerritories =
    CommunicationTerritorialService.listAuthorizedTerritories.bind(CommunicationTerritorialService);
}
