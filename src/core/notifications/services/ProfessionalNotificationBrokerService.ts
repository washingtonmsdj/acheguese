import { invokeNullableSupabaseBroker } from "@/core/infrastructure/edge-functions/edgeFunctionBroker";
import { professionalNotificationKey } from "@/core/professional/services/professionalLeadNotificationGate";

export type ProfessionalNotificationAction = "leadMessage" | "leadQuote";

export interface ProfessionalNotificationParams {
  messageId?: string;
  quoteId?: string;
}

const FUNCTION_NAME = "professional-notifications-rpc";
const SERVICE_NAME = "ProfessionalNotificationBrokerService";

/**
 * Replay na mesma sessão não redispara: chamada concorrente compartilha a
 * promessa e id já despachado com sucesso não chama a Edge de novo.
 * Falha (null) libera retry explícito. Dedupe entre sessões/dispositivos
 * exige a idempotency_key do outbox (migration pós-#660) — ver
 * professionalLeadNotificationGate.ts.
 */
const dispatched = new Set<string>();
const inFlight = new Map<string, Promise<unknown | null>>();

export class ProfessionalNotificationBrokerService {
  static async notify(
    action: ProfessionalNotificationAction,
    params: ProfessionalNotificationParams,
  ): Promise<unknown | null> {
    const id = params.messageId ?? params.quoteId;
    if (!id) return null;
    const key = professionalNotificationKey(action, id);
    if (dispatched.has(key)) return null;
    const pending = inFlight.get(key);
    if (pending) return pending;

    const request = invokeNullableSupabaseBroker<unknown, ProfessionalNotificationAction>({
      action,
      functionName: FUNCTION_NAME,
      params,
      serviceName: SERVICE_NAME,
    }).then((result) => {
      if (result !== null) dispatched.add(key);
      return result;
    }).finally(() => {
      inFlight.delete(key);
    });
    inFlight.set(key, request);
    return request;
  }

  static async notifyLeadMessage(messageId: string): Promise<unknown | null> {
    return this.notify("leadMessage", { messageId });
  }

  static async notifyLeadQuote(quoteId: string): Promise<unknown | null> {
    return this.notify("leadQuote", { quoteId });
  }
}
