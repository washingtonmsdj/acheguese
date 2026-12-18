import {
  getDriverProfiles,
  getTopDrivers,
} from "@/core/mobility/services/MobilityServiceDriverQueries";
import { DriverModerationEventsService } from "@/core/mobility/services/runtime";
import type { DriverModerationAction, DriverModerationEvent } from "@/core/mobility/services/runtime";
import { AdminDriverPresenceReadService } from "@/core/admin/services/AdminDriverPresenceReadService";
import { motoboyFlagService } from "@/core/mobility/services/MotoboyFlagService";

export type { DriverModerationAction, DriverModerationEvent };

function getProfileId(value: unknown): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const profileId = (value as { profile_id?: unknown }).profile_id;
  return typeof profileId === "string" ? profileId : null;
}

export class AdminMobilityRuntimeService {
  async getDriverProfiles(): Promise<{ data: unknown[]; error: unknown }> {
    const result = await getDriverProfiles();
    if (result.error || result.data.length === 0) return result;

    const profileIds = result.data
      .map(getProfileId)
      .filter((profileId): profileId is string => Boolean(profileId));
    const presence = await AdminDriverPresenceReadService.list(profileIds);
    const presenceByProfile = new Map(presence.map((row) => [row.profile_id, row]));

    return {
      ...result,
      data: result.data.map((row) => {
        const profileId = getProfileId(row);
        if (!profileId || !row || typeof row !== "object" || Array.isArray(row)) {
          return row;
        }
        const operational = presenceByProfile.get(profileId);
        return {
          ...(row as Record<string, unknown>),
          is_online: operational?.is_online ?? false,
          is_available: operational?.is_available ?? false,
          last_location_update: operational?.last_location_update ?? null,
        };
      }),
    };
  }

  async getTopDrivers(opts: { minRides?: number; limit?: number } = {}): Promise<unknown[]> {
    return getTopDrivers(opts);
  }

  async createDriverModerationEvent(input: {
    driverProfileId: string;
    action: DriverModerationAction;
    reason?: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    await DriverModerationEventsService.createEvent(input);
  }

  async listDriverModerationEvents(driverProfileId: string): Promise<DriverModerationEvent[]> {
    return DriverModerationEventsService.listByDriverProfile(driverProfileId);
  }

  /**
   * Intencao configurada (config), sem status. Nao autoriza operacao.
   * Territorio explicito: null/undefined => false, nunca a localizacao
   * ativa (diferenca preservada do runtime; Onda 15). Regra da flag no
   * nucleo unico MotoboyFlagService (SSOT D36).
   */
  async isMotoboyConfiguredEnabled(locationId: string | null | undefined): Promise<boolean> {
    if (!locationId) return false;
    return motoboyFlagService.isConfiguredEnabled(locationId);
  }

  /**
   * Intencao + status numa leitura so, para exibicao admin. Propaga erro
   * de leitura: o painel nao deve afirmar/salvar estado nao lido.
   */
  async getMotoboyAdminState(locationId: string): Promise<{
    configuredEnabled: boolean;
    mobilityActive: boolean;
  }> {
    return motoboyFlagService.getAdminState(locationId);
  }

  /** Motoboy EFETIVO: mobilidade ativa E motoboy_enabled=true. Fail-closed. */
  async isMotoboyEnabled(locationId: string | null | undefined): Promise<boolean> {
    if (!locationId) return false;
    return motoboyFlagService.isEnabled(locationId);
  }

  async setMotoboyEnabled(locationId: string, enabled: boolean): Promise<void> {
    return motoboyFlagService.setEnabled(locationId, enabled);
  }

  async setMobilityEnabled(locationId: string, enabled: boolean): Promise<void> {
    return motoboyFlagService.setMobilityEnabled(locationId, enabled);
  }
}

export const adminMobilityRuntimeService = new AdminMobilityRuntimeService();
