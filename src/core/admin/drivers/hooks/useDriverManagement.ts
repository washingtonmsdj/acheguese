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
import {
  adminDriverProfileIds,
  mapAdminDriverRows,
} from "../utils/driverReadModel";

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

      // Composição fail-closed (onda 308B): linha fora do contrato lança
      // e cai no catch, em vez de sumir do total ou virar
      // nome/nota/presença inventados.
      const profileIds = adminDriverProfileIds(driversData);
      const moderationMap =
        profileIds.length > 0
          ? await AdminDriverModerationService.getModerationRows(profileIds)
          : new Map<string, DriverModerationRow>();
      if (!isCurrent()) return;
      const driverReadModels = mapAdminDriverRows(driversData, moderationMap);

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
