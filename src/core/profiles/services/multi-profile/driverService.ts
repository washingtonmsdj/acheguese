/**
 * DRIVER SERVICE - FASE 3
 * Service layer para atributos cadastrais de perfis driver.
 * Estado online/disponivel/localizacao pertence a DriverAvailabilityService.
 */
import { supabase } from '@/integrations/supabase';
import type { DriverData, ServiceResponse } from './types';
import { sanitizeDriverSelfServiceUpdate } from '@/core/mobility/services/driverDataSelfService';
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";

const DRIVER_DATA_PROFILE_EDITOR_SELECT = [
  'profile_id',
  'license_number',
  'license_category',
  'license_expiry',
  'license_state',
  'vehicle_type',
  'vehicle_plate',
  'vehicle_model',
  'vehicle_year',
  'vehicle_color',
  'documents_verified',
  'documents_verified_at',
  'background_check_status',
  'background_check_date',
  'created_at',
  'updated_at',
].join(',');


interface QueryError {
  message?: string | null;
}

interface QueryArrayResult<TRow> {
  data: TRow[] | null;
  error: QueryError | null;
}

interface QuerySingleResult<TRow> {
  data: TRow | null;
  error: QueryError | null;
}

interface QueryBuilder<TRow> extends PromiseLike<QueryArrayResult<TRow>> {
  select: (columns?: string) => QueryBuilder<TRow>;
  update: (values: unknown) => QueryBuilder<TRow>;
  eq: (column: string, value: unknown) => QueryBuilder<TRow>;
  single: () => Promise<QuerySingleResult<TRow>>;
  maybeSingle: () => Promise<QuerySingleResult<TRow>>;
}

interface DriverDbClient {
  from: <TRow = never>(table: string) => QueryBuilder<TRow>;
  rpc: <TRow = unknown>(
    fn: string,
    params?: Record<string, unknown>,
  ) => Promise<QuerySingleResult<TRow>>;
}

const driverDb = supabase as unknown as DriverDbClient;

export class DriverService {
  /**
   * Busca somente o agregado cadastral usado pelo editor de perfil.
   * Estado operacional e GPS sao lidos no owner driver_availability.
   */
  static async getDriverData(profileId: string): Promise<DriverData | null> {
    // `null` = somente extensão ausente; erro de leitura propaga
    // (erro ≠ vazio), mesmo contrato de getBusinessProfileExtension.
    // Colapsar erro em `null` abria o editor vazio e fazia o save sem
    // alterações falhar como "Driver data not found".
    const { data, error } = await driverDb
      .from<DriverData>('driver_data')
      .select(DRIVER_DATA_PROFILE_EDITOR_SELECT)
      .eq('profile_id', profileId)
      .maybeSingle();

    if (error) throw error;

    return data;
  }

  /**
   * Atualiza somente atributos cadastrais self-service (CNH/veiculo).
   * Presenca, disponibilidade e GPS sao rejeitados pelo sanitizer e devem usar
   * DriverAvailabilityService / mobility-rpc.
   */
  static async updateDriverData(
    profileId: string,
    updates: Partial<Omit<DriverData, 'profile_id' | 'created_at' | 'updated_at'>>
  ): Promise<ServiceResponse<DriverData>> {
    try {
      const safeUpdates = sanitizeDriverSelfServiceUpdate(
        updates as Record<string, unknown>,
      );

      if (Object.keys(safeUpdates).length === 0) {
        const current = await this.getDriverData(profileId);
        if (!current) {
          return { success: false, error: 'Driver data not found' };
        }
        return { success: true, data: current };
      }

      const { data, error } = await driverDb.rpc<DriverData>(
        'update_owned_driver_data',
        {
          p_profile_id: profileId,
          p_updates: safeUpdates,
        },
      );

      if (error) throw error;

      return {
        success: true,
        data: data as DriverData,
      };
    } catch (error: unknown) {
      return {
        success: false,
        error: getFriendlyErrorMessage(error, 'Não foi possível atualizar os dados de motorista.'),
      };
    }
  }
}
