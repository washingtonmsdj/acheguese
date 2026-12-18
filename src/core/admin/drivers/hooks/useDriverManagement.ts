/* eslint-disable react-hooks/exhaustive-deps */
/**
 * useDriverManagement
 *
 * Hook para gerenciar motoristas (carregar, aprovar, rejeitar, suspender, etc).
 * SSOT: persistencia de moderacao em profiles/eventos; presenca operacional
 * pertence a driver_availability e nunca e forjada pelo Admin.
 */

import { useEffect, useRef, useState } from "react";
import { useToast } from "@/shared/hooks/use-toast";
import { AdminUserService } from "@/core/admin/services/AdminUserService";
import { logger } from "@/shared/utils/logger";
import type { DriverRequest, SuspensionHistoryEntry } from "../sections/types";
import {
  adminMobilityRuntimeService,
  type DriverModerationAction,
} from "@/core/admin/services/AdminMobilityRuntimeService";
import {
  AdminDriverModerationService,
  type DriverModerationRow,
} from "@/core/admin/services/AdminDriverModerationService";
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";

type AdminDriverRow = {
  profile_id: string;
  name?: string | null;
  avatar_url?: string | null;
  vehicle_plate?: string | null;
  vehicle_model?: string | null;
  vehicle_year?: number | null;
  license_number?: string | null;
  license_category?: string | null;
  license_expiry?: string | null;
  license_state?: string | null;
  is_verified?: boolean | null;
  is_online?: boolean | null;
  rating?: number | null;
  total_rides?: number | null;
  created_at: string;
  updated_at?: string | null;
  neighborhood?: string | null;
  city?: string | null;
};

// Nota/contagem desconhecidas nao viram zero: nota so e provada em (0,5]
// e contagem so inteira >= 0; o resto (nulo, ausente, fora da faixa, tipo
// errado) e desconhecido (null) e a UI mostra "—".
function provenRating(value: unknown): number | null {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    value > 0 &&
    value <= 5
    ? value
    : null;
}

function provenTotalRides(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0
    ? value
    : null;
}

function isAdminDriverRow(value: unknown): value is AdminDriverRow {
  return (
    Boolean(value) &&
    typeof value === "object" &&
    "profile_id" in value &&
    typeof (value as { profile_id?: unknown }).profile_id === "string" &&
    "created_at" in value &&
    typeof (value as { created_at?: unknown }).created_at === "string"
  );
}


export function useDriverManagement(canModerate: boolean, isChecking: boolean) {
  const { toast } = useToast();
  const [drivers, setDrivers] = useState<DriverRequest[]>([]);
  const [loading, setLoading] = useState(true);
  // Erro de carga != fila vazia: sem isto a pagina afirmava total 0 /
  // "nenhum motorista" sobre uma leitura que falhou.
  const [loadError, setLoadError] = useState<string | null>(null);
  const loadSeqRef = useRef(0);
  const [processing, setProcessing] = useState(false);
  // Trava sincrona de voo: `processing` (state) nao impede duplo envio no
  // mesmo tick nem acao concorrente sobre outro motorista.
  const processingRef = useRef(false);

  // Retorna true somente com ack completo; false = sem ack (dialogo/motivo
  // do alvo devem sobreviver na pagina). Alvo vazio nunca vai ao servico.
  const runModeration = async (
    driver: DriverRequest,
    run: () => Promise<void>,
  ): Promise<boolean> => {
    if (processingRef.current || !driver.profile_id?.trim()) return false;
    processingRef.current = true;
    setProcessing(true);
    try {
      await run();
      return true;
    } catch {
      return false;
    } finally {
      processingRef.current = false;
      setProcessing(false);
    }
  };

  const appendModerationEvent = async (params: {
    driverProfileId: string;
    action: DriverModerationAction;
    reason?: string;
    metadata?: Record<string, unknown>;
  }) => {
    await adminMobilityRuntimeService.createDriverModerationEvent({
      driverProfileId: params.driverProfileId,
      action: params.action,
      reason: params.reason,
      metadata: params.metadata,
    });
  };

  useEffect(() => {
    if (!isChecking && canModerate) {
      void loadDrivers();
    }
  }, [canModerate, isChecking]);

  const loadDrivers = async () => {
    // So a carga mais recente aplica resultado: resposta antiga (sucesso ou
    // erro) nao sobrescreve a lista nem o estado da carga nova.
    const seq = ++loadSeqRef.current;
    const isCurrent = () => seq === loadSeqRef.current;
    setLoading(true);
    try {
      const { data: driversData, error } =
        await adminMobilityRuntimeService.getDriverProfiles();
      if (!isCurrent()) return;
      if (error) throw error;
      if (!Array.isArray(driversData)) {
        throw new Error("Lista de motoristas sem confirmacao do servidor.");
      }
      // Linha invalida/duplicada descartada em silencio subcontaria a fila.
      if (!driversData.every(isAdminDriverRow)) {
        throw new Error("Lista de motoristas com linha invalida.");
      }
      const driverRows = driversData;
      const profileIds = driverRows.map((driver) => driver.profile_id);
      if (new Set(profileIds).size !== profileIds.length) {
        throw new Error("Lista de motoristas com perfil duplicado.");
      }

      let moderationMap = new Map<string, DriverModerationRow>();
      if (profileIds.length > 0) {
        moderationMap =
          await AdminDriverModerationService.getModerationRows(profileIds);
        if (!isCurrent()) return;
        // Moderacao ausente para um alvo nao vira "nao suspenso"/status
        // inventado: a leitura inteira nao esta provada.
        if (profileIds.some((profileId) => !moderationMap.has(profileId))) {
          throw new Error("Moderacao de motorista sem confirmacao.");
        }
      }

      const driverReadModels: DriverRequest[] = driverRows.map((driverRow) => {
        const moderation = moderationMap.get(driverRow.profile_id);
        const verificationStatus = AdminDriverModerationService.resolveVerificationStatus({
          verificationStatus: moderation?.verification_status,
          fallbackVerified: Boolean(driverRow.is_verified),
        });

        return {
          id: driverRow.profile_id,
          profile_id: driverRow.profile_id,
          name: driverRow.name ?? "Motorista",
          avatar_url: driverRow.avatar_url ?? null,
          vehicle_plate: driverRow.vehicle_plate ?? null,
          vehicle_model: driverRow.vehicle_model ?? null,
          vehicle_year: driverRow.vehicle_year ?? null,
          license_number: driverRow.license_number ?? null,
          license_category: driverRow.license_category ?? null,
          license_expiry: driverRow.license_expiry ?? null,
          license_state: driverRow.license_state ?? null,
          is_online: Boolean(driverRow.is_online),
          rating: provenRating(driverRow.rating),
          total_rides: provenTotalRides(driverRow.total_rides),
          created_at: driverRow.created_at,
          updated_at: driverRow.updated_at ?? null,
          neighborhood: driverRow.neighborhood ?? null,
          city: driverRow.city ?? null,
          verification_status: verificationStatus,
          verification_rejection_reason: moderation?.verification_rejection_reason ?? null,
          is_suspended: moderation?.is_suspended ?? false,
          suspended_at: moderation?.suspended_at ?? null,
          suspended_until: moderation?.suspended_until ?? null,
          suspension_reason: moderation?.suspension_reason ?? null,
        };
      });

      setDrivers(driverReadModels);
      setLoadError(null);
    } catch (error) {
      if (!isCurrent()) return;
      logger.error("Erro ao carregar motoristas:", error as Error);
      // Preserva a ultima lista conhecida (recarga pos-ack com erro nao
      // apaga a fila); loadError marca que ela pode estar desatualizada.
      setLoadError("Nao foi possivel carregar a lista de motoristas.");
      toast({
        title: "Erro ao carregar motoristas",
        description: "Nao foi possivel carregar a lista de motoristas.",
        variant: "destructive",
      });
    } finally {
      if (isCurrent()) setLoading(false);
    }
  };

  const handleApprove = async (driver: DriverRequest): Promise<boolean> =>
    runModeration(driver, async () => {
    try {
      await appendModerationEvent({
        driverProfileId: driver.profile_id,
        action: "approved",
      });

      toast({
        title: "Motorista aprovado",
        description: `${driver.name ?? "Motorista"} foi aprovado na moderacao.`,
      });
      await loadDrivers();
    } catch (error) {
      toast({
        title: "Erro",
        description: getFriendlyErrorMessage(error, "Nao foi possivel aprovar o motorista."),
        variant: "destructive",
      });
      throw error;
    }
    });

  const handleReject = async (
    driver: DriverRequest,
    reason: string,
  ): Promise<boolean> => {
    if (!reason.trim()) {
      toast({
        title: "Motivo obrigatorio",
        description: "Informe o motivo da rejeicao.",
        variant: "destructive",
      });
      return false;
    }

    return runModeration(driver, async () => {
    try {
      await appendModerationEvent({
        driverProfileId: driver.profile_id,
        action: "rejected",
        reason: reason.trim(),
      });

      toast({
        title: "Cadastro rejeitado",
        description: `${driver.name ?? "Motorista"} foi marcado como rejeitado.`,
      });
      await loadDrivers();
    } catch (error) {
      toast({
        title: "Erro",
        description: getFriendlyErrorMessage(error, "Nao foi possivel rejeitar o cadastro."),
        variant: "destructive",
      });
      throw error;
    }
    });
  };

  const handleSuspend = async (
    driver: DriverRequest,
    reason: string,
  ): Promise<boolean> =>
    runModeration(driver, async () => {
    try {
      const suspensionReason = reason || "Suspenso pelo administrador";
      const suspendedUntil = new Date();
      suspendedUntil.setDate(suspendedUntil.getDate() + 30);
      await AdminUserService.suspendProfile(
        driver.profile_id,
        suspensionReason,
        suspendedUntil,
      );

      await appendModerationEvent({
        driverProfileId: driver.profile_id,
        action: "suspended",
        reason: suspensionReason,
      });

      toast({
        title: "Motorista suspenso",
        description: `${driver.name ?? "Motorista"} foi suspenso e nao podera aceitar corridas.`,
      });

      await loadDrivers();
    } catch (error) {
      logger.error("Erro ao suspender motorista:", error as Error);
      toast({
        title: "Erro",
        description: "Nao foi possivel suspender o motorista.",
        variant: "destructive",
      });
      throw error;
    }
    });

  const handleReactivate = async (driver: DriverRequest): Promise<boolean> =>
    runModeration(driver, async () => {
    try {
      await AdminUserService.unsuspendProfile(driver.profile_id);
      await appendModerationEvent({
        driverProfileId: driver.profile_id,
        action: "reactivated",
      });

      toast({
        title: "Motorista reativado",
        description: `${driver.name ?? "Motorista"} foi reativado. O proprio motorista precisa ficar online para voltar a receber ofertas.`,
      });

      await loadDrivers();
    } catch (error) {
      logger.error("Erro ao reativar motorista:", error as Error);
      toast({
        title: "Erro",
        description: "Nao foi possivel reativar o motorista.",
        variant: "destructive",
      });
      throw error;
    }
    });

  // Erro propaga para a pagina (toast + historico limpo): [] esconderia
  // suspensoes reais atras de um historico aparentemente vazio.
  const loadSuspensionHistory = async (driverProfileId: string): Promise<SuspensionHistoryEntry[]> => {
    const events = await adminMobilityRuntimeService.listDriverModerationEvents(driverProfileId);
    if (events.length > 0) {
      return events.map((event) => ({
        id: event.id,
        action: event.action,
        reason: event.reason || undefined,
        admin_name: event.admin_name || "Admin",
        created_at: event.created_at,
      }));
    }

    return await AdminDriverModerationService.getFallbackSuspensionHistory(driverProfileId) as SuspensionHistoryEntry[];
  };

  return {
    drivers,
    loading,
    loadError,
    processing,
    loadDrivers,
    handleApprove,
    handleReject,
    handleSuspend,
    handleReactivate,
    loadSuspensionHistory,
  };
}
