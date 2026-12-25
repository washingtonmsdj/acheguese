import { invokeSupabaseBroker } from "@/core/infrastructure/edge-functions/edgeFunctionBroker";

export type SessionRpcAction =
  | "getActiveProfile"
  | "switchActiveProfile"
  | "checkMfaRequired"
  | "revokeAllSessions";

export interface SessionRpcProfileRow {
  id: string;
  user_id: string;
  name: string;
  display_name: string | null;
  username: string | null;
  avatar_url: string | null;
  bio: string | null;
  profile_type: string;
  city: string | null;
  neighborhood: string | null;
  state: string | null;
  street?: string | null;
  telefone: string | null;
  whatsapp: string | null;
  location_id: string | null;
  is_active: boolean;
  verified: boolean | null;
  created_at: string;
}

interface ActiveProfileBrokerData {
  profile: SessionRpcProfileRow | null;
}

interface SwitchProfileBrokerData {
  ok: boolean;
}

interface MfaRequiredBrokerData {
  required: boolean;
}

export interface RevokeAllSessionsBrokerData {
  revoked: boolean;
  scope: "others" | "global";
  requiresLocalSignOut: boolean;
}

const FUNCTION_NAME = "session-rpc";
const SERVICE_NAME = "SessionRpcService";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function invalidPayload(action: SessionRpcAction): Error {
  return new Error(`${SERVICE_NAME} broker returned an invalid ${action} payload`);
}

/**
 * Fronteira cliente da sessão/MFA: indisponibilidade do broker nunca vira
 * "sem perfil", "MFA não exigido" ou sucesso de revogação. O broker estrito
 * propaga erro/ausência de `data`; aqui cada payload ainda é validado na
 * forma, porque um 2xx malformado também não é autoridade (erro ≠ vazio,
 * fail-closed). `profile: null` e `ok: false` continuam sendo as únicas
 * respostas vazias/recusas legítimas, pois são explícitas do servidor.
 */
export class SessionRpcService {
  private static async invoke<T>(
    action: SessionRpcAction,
    params: Record<string, unknown> = {},
  ): Promise<T> {
    return invokeSupabaseBroker<T, SessionRpcAction>({
      action,
      functionName: FUNCTION_NAME,
      params,
      serviceName: SERVICE_NAME,
    });
  }

  static async getActiveProfile(): Promise<SessionRpcProfileRow | null> {
    const result: unknown =
      await this.invoke<ActiveProfileBrokerData>("getActiveProfile");
    if (!isRecord(result) || !("profile" in result)) {
      throw invalidPayload("getActiveProfile");
    }
    const profile = result.profile;
    if (profile === null) return null;
    if (
      !isRecord(profile) ||
      typeof profile.id !== "string" ||
      !profile.id ||
      typeof profile.user_id !== "string" ||
      !profile.user_id
    ) {
      throw invalidPayload("getActiveProfile");
    }
    return profile as unknown as SessionRpcProfileRow;
  }

  static async switchActiveProfile(profileId: string): Promise<boolean> {
    const result: unknown = await this.invoke<SwitchProfileBrokerData>(
      "switchActiveProfile",
      {
        profileId,
      },
    );
    if (!isRecord(result) || typeof result.ok !== "boolean") {
      throw invalidPayload("switchActiveProfile");
    }
    return result.ok;
  }

  static async checkMfaRequired(): Promise<boolean> {
    const result: unknown =
      await this.invoke<MfaRequiredBrokerData>("checkMfaRequired");
    if (!isRecord(result) || typeof result.required !== "boolean") {
      throw invalidPayload("checkMfaRequired");
    }
    return result.required;
  }

  static async revokeAllSessions(
    exceptCurrent = true,
    reason?: string,
  ): Promise<RevokeAllSessionsBrokerData> {
    const result: unknown = await this.invoke<RevokeAllSessionsBrokerData>(
      "revokeAllSessions",
      {
        exceptCurrent,
        reason,
      },
    );
    const expectedScope = exceptCurrent ? "others" : "global";
    if (
      !isRecord(result) ||
      result.revoked !== true ||
      result.scope !== expectedScope ||
      result.requiresLocalSignOut !== !exceptCurrent
    ) {
      throw invalidPayload("revokeAllSessions");
    }
    return result as unknown as RevokeAllSessionsBrokerData;
  }
}
