import { invokeSupabaseBroker } from "@/core/infrastructure/edge-functions/edgeFunctionBroker";
import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import {
  mapEventParticipantRow,
  mapEventRow,
  toValidDateString,
  type EventRowWithLegacyCity,
} from "@/core/community-events/mappers";
import {
  validateCreateEventInput,
  validateUpdateEventInput,
} from "@/core/community-events/eventValidation";
import type {
  CreateEventInput,
  EventCheckInByCodeResult,
  EventParticipantRow,
  PublicEvent,
  UpdateEventInput,
} from "@/core/community-events/types";
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";

type EventRpcAction =
  | "joinEvent"
  | "leaveEvent"
  | "checkInEvent"
  | "checkInEventByCode"
  | "markReviewHelpful";

interface EventJoinResult {
  joined: boolean;
  alreadyParticipating: boolean;
  participantId: string;
  checkinCode: string;
  joinedAt: string;
  currentParticipants: number;
}

interface EventLeaveResult {
  left: boolean;
  participantId: string | null;
  currentParticipants: number;
}

interface EventCheckInResult {
  participantId: string;
  profileId: string;
  checkedInAt: string;
}

interface EventReviewHelpfulResult {
  marked: boolean;
  alreadyMarked: boolean;
}

const EVENT_RPC_FUNCTION_NAME = "event-rpc";
const SERVICE_NAME = "EventMutationService";


async function invokeEventRpc<TResult>(
  action: EventRpcAction,
  params: Record<string, unknown>,
): Promise<TResult> {
  return invokeSupabaseBroker<TResult, EventRpcAction>({
    action,
    functionName: EVENT_RPC_FUNCTION_NAME,
    noDataMessage: "Event broker returned no data",
    params,
    serviceName: SERVICE_NAME,
  });
}

export class EventMutationService {
  async createEvent(profileId: string, input: CreateEventInput): Promise<PublicEvent> {
    const validation = validateCreateEventInput(input);
    if (validation.valid === false) throw new Error(validation.message);

    try {
      const { data, error } = await supabase
        .from("events")
        .insert({
          ...input,
          organizer_profile_id: profileId,
          current_participants: 0,
          status: "upcoming",
        })
        .select()
        .single();

      if (error) throw error;
      return mapEventRow(data as EventRowWithLegacyCity);
    } catch (error: unknown) {
      logger.error("EventMutationService.createEvent", error);
      throw new Error(`Erro ao criar evento: ${getFriendlyErrorMessage(error)}`);
    }
  }

  async updateEvent(id: string, updates: UpdateEventInput): Promise<PublicEvent> {
    // Intervalo (início/término) é cruzado: update parcial que mexe numa
    // ponta precisa validar contra a outra ponta já gravada.
    let current: { date?: string | null; end_date?: string | null } | null = null;
    if (updates.date !== undefined || updates.end_date !== undefined) {
      const { data, error } = await supabase
        .from("events")
        .select("date, end_date")
        .eq("id", id)
        .maybeSingle();

      if (error) {
        logger.error("EventMutationService.updateEvent.current", error);
        throw new Error(`Erro ao atualizar evento: ${getFriendlyErrorMessage(error)}`);
      }
      if (!data) throw new Error("Evento não encontrado.");
      current = data as { date?: string | null; end_date?: string | null };
    }

    const validation = validateUpdateEventInput(updates, current);
    if (validation.valid === false) throw new Error(validation.message);

    try {
      const { data, error } = await supabase
        .from("events")
        .update(updates)
        .eq("id", id)
        .select()
        .single();

      if (error) throw error;
      return mapEventRow(data as EventRowWithLegacyCity);
    } catch (error: unknown) {
      logger.error("EventMutationService.updateEvent", error);
      throw new Error(`Erro ao atualizar evento: ${getFriendlyErrorMessage(error)}`);
    }
  }

  async deleteEvent(id: string): Promise<void> {
    try {
      const { data, error } = await supabase.from("events").delete().eq("id", id).select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("Evento não encontrado ou sem permissão.");
    } catch (error: unknown) {
      logger.error("EventMutationService.deleteEvent", error);
      throw new Error(`Erro ao deletar evento: ${getFriendlyErrorMessage(error)}`);
    }
  }

  async joinEvent(eventId: string, profileId: string): Promise<void> {
    try {
      const result = await invokeEventRpc<Partial<EventJoinResult>>("joinEvent", {
        eventId,
        profileId,
      });
      // O broker devolve { joined: false } quando a RPC não retorna
      // dado: sem joined/alreadyParticipating confirmados, nada foi
      // inscrito — sucesso aqui afirmaria "Vaga garantida" falso.
      if (result?.joined !== true && result?.alreadyParticipating !== true) {
        throw new Error("Inscrição não confirmada pelo servidor. Tente novamente.");
      }
    } catch (error: unknown) {
      logger.error("EventMutationService.joinEvent", error);
      throw new Error(`Erro ao participar do evento: ${getFriendlyErrorMessage(error)}`);
    }
  }

  async leaveEvent(eventId: string, profileId: string): Promise<void> {
    try {
      const result = await invokeEventRpc<Partial<EventLeaveResult>>("leaveEvent", {
        eventId,
        profileId,
      });
      // left=false = nenhuma inscrição foi removida (broker sem dado
      // ou participante ausente): cancelar/remover não pode afirmar
      // sucesso sobre uma vaga que não foi liberada por esta ação.
      if (result?.left !== true) {
        throw new Error(
          "Cancelamento não confirmado: inscrição não encontrada neste evento.",
        );
      }
    } catch (error: unknown) {
      logger.error("EventMutationService.leaveEvent", error);
      throw new Error(`Erro ao sair do evento: ${getFriendlyErrorMessage(error)}`);
    }
  }

  async isParticipating(eventId: string, profileId: string): Promise<boolean> {
    try {
      const { data, error } = await supabase
        .from("event_participants")
        .select("id")
        .eq("event_id", eventId)
        .eq("profile_id", profileId)
        .maybeSingle();

      if (error) throw error;
      return Boolean(data);
    } catch (error: unknown) {
      // Erro != nao-participante (onda 283B): falso aqui liberava
      // reinscricao/QR com estado desconhecido. Quem chama mostra
      // erro honesto + retry.
      logger.error("EventMutationService.isParticipating", error);
      throw new Error(`Erro ao verificar participacao: ${getFriendlyErrorMessage(error)}`);
    }
  }

  async getEventParticipants(eventId: string): Promise<EventParticipantRow[]> {
    try {
      const { data, error } = await supabase
        .from("event_participants")
        .select("profile_id, joined_at, checked_in_at, profiles(id, name, avatar_url)")
        .eq("event_id", eventId);

      if (error) throw error;
      const seen = new Set<string>();
      return ((data ?? []) as unknown[])
        .map(mapEventParticipantRow)
        .filter((row): row is EventParticipantRow => {
          if (!row || seen.has(row.profile_id)) return false;
          seen.add(row.profile_id);
          return true;
        });
    } catch (error: unknown) {
      // Erro != nenhum participante (onda 283B).
      logger.error("EventMutationService.getEventParticipants", error);
      throw new Error(`Erro ao listar participantes: ${getFriendlyErrorMessage(error)}`);
    }
  }

  async getParticipantCheckinCode(eventId: string, profileId: string): Promise<string> {
    try {
      const { data, error } = await supabase
        .from("event_participants")
        .select("checkin_code")
        .eq("event_id", eventId)
        .eq("profile_id", profileId)
        .maybeSingle();

      if (error) throw error;
      const code = (data as { checkin_code?: string } | null)?.checkin_code?.trim();
      if (!code) throw new Error("Participacao no evento nao encontrada.");
      return code;
    } catch (error: unknown) {
      logger.error("EventMutationService.getParticipantCheckinCode", error);
      throw new Error(`Erro ao gerar token de check-in: ${getFriendlyErrorMessage(error)}`);
    }
  }

  async checkInEvent(eventId: string, profileId: string): Promise<string> {
    try {
      const result = await invokeEventRpc<Partial<EventCheckInResult>>("checkInEvent", {
        eventId,
        profileId,
      });
      // O broker devolve { error: "internal_error" } sem dado da RPC:
      // checkedInAt ausente/inválido não é check-in confirmado.
      const checkedInAt = toValidDateString(result?.checkedInAt);
      if (!checkedInAt) {
        throw new Error("Check-in não confirmado pelo servidor. Tente novamente.");
      }
      return checkedInAt;
    } catch (error: unknown) {
      logger.error("EventMutationService.checkInEvent", error);
      throw new Error(`Erro ao fazer check-in: ${getFriendlyErrorMessage(error)}`);
    }
  }

  async checkInEventByCode(
    eventId: string,
    checkinCode: string,
  ): Promise<EventCheckInByCodeResult> {
    try {
      const row = await invokeEventRpc<Partial<EventCheckInResult>>("checkInEventByCode", {
        eventId,
        checkinCode,
      });
      const checkedInAt = toValidDateString(row?.checkedInAt);
      if (!row?.profileId || !checkedInAt) {
        throw new Error("Check-in não confirmado pelo servidor. Tente novamente.");
      }
      return {
        profileId: row.profileId,
        checkedInAt,
      };
    } catch (error: unknown) {
      logger.error("EventMutationService.checkInEventByCode", error);
      throw new Error(`Erro ao validar check-in por codigo: ${getFriendlyErrorMessage(error)}`);
    }
  }

  async markReviewHelpful(reviewId: string, profileId: string): Promise<void> {
    try {
      const result = await invokeEventRpc<Partial<EventReviewHelpfulResult>>(
        "markReviewHelpful",
        { reviewId, profileId },
      );
      // { marked: false, alreadyMarked: false } é o fallback do broker
      // sem dado da RPC: nenhum voto foi registrado.
      if (result?.marked !== true && result?.alreadyMarked !== true) {
        throw new Error("Utilidade não registrada pelo servidor. Tente novamente.");
      }
    } catch (error: unknown) {
      logger.error("EventMutationService.markReviewHelpful", error);
      throw new Error(`Erro ao registrar utilidade: ${getFriendlyErrorMessage(error)}`);
    }
  }

  async getCheckInStatus(eventId: string, profileId: string): Promise<string | null> {
    try {
      const { data, error } = await supabase
        .from("event_participants")
        .select("checked_in_at")
        .eq("event_id", eventId)
        .eq("profile_id", profileId)
        .maybeSingle();

      if (error) throw error;
      return toValidDateString((data as { checked_in_at?: string } | null)?.checked_in_at);
    } catch (error: unknown) {
      // Erro != sem check-in (onda 283B): null aqui escondia check-in
      // ja feito e oferecia refazer.
      logger.error("EventMutationService.getCheckInStatus", error);
      throw new Error(`Erro ao verificar check-in: ${getFriendlyErrorMessage(error)}`);
    }
  }
}

export const eventMutationService = new EventMutationService();
