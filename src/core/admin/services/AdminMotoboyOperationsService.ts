import { AdminMotoboyReadService } from "@/core/admin/services/AdminMotoboyReadService";
import type {
  AdminMotoboyDeliveryWindow,
  AdminMotoboyStatsRow,
} from "@/core/admin/services/AdminMotoboyReadService";
import { RideOperationalService } from "@/core/mobility/core/RideOperationalService";
import {
  RIDE_STATE,
  RideStateMachine,
  type RideState,
} from "@/core/mobility/core/RideStateMachine";
import { MobilityRpcService } from "@/core/mobility/services/MobilityRpcService";
import { RideOperationalContextReadService } from "@/core/mobility/services/RideOperationalContextReadService";

export type {
  AdminMotoboyDelivery,
  AdminMotoboyDeliveryWindow,
} from "@/core/admin/services/AdminMotoboyReadService";

const ADMIN_CANCELLATION_TARGETS: readonly RideState[] = [
  RIDE_STATE.CANCELLED_BY_PASSENGER,
  RIDE_STATE.CANCELLED_BY_DRIVER,
  RIDE_STATE.FAILED,
];

function resolveAdminCancellationTarget(currentState: RideState): RideState | null {
  return (
    ADMIN_CANCELLATION_TARGETS.find((targetState) =>
      RideStateMachine.canTransition(currentState, targetState),
    ) ?? null
  );
}

/**
 * Identidade provada da entrega alvo: id em branco nunca vira consulta nem
 * mutacao, e o valor aparado e o unico usado nas chamadas e nas conferencias
 * de retorno (sucesso de outra entrega nunca prova esta).
 */
function requireRideId(rideId: string): string {
  if (typeof rideId !== "string" || rideId.trim() === "") {
    throw new Error("Entrega nao identificada para operacao administrativa");
  }
  return rideId.trim();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object";
}

export class AdminMotoboyOperationsService {
  static canCancelOperational(status: string): boolean {
    return resolveAdminCancellationTarget(status as RideState) !== null;
  }

  static canRedispatch(status: string): boolean {
    return (
      status === RIDE_STATE.DRIVER_ASSIGNED ||
      status === RIDE_STATE.DRIVER_ACCEPTED
    );
  }

  static async listDeliveries(filters: {
    status?: string;
    sourceType?: string;
    limit?: number;
  }): Promise<AdminMotoboyDeliveryWindow> {
    return AdminMotoboyReadService.listDeliveries(filters);
  }

  static async listStatsRows(): Promise<AdminMotoboyStatsRow[]> {
    return AdminMotoboyReadService.listStatsRows();
  }

  /**
   * Intervencao administrativa preservando o motor operacional.
   *
   * O admin nao falsifica mais toda intervencao como
   * `cancelled_by_passenger`. O estado de destino e derivado das transicoes
   * realmente permitidas e a mutacao passa pelo mesmo owner atomico das
   * operacoes normais, incluindo auditoria e efeitos pos-transicao.
   *
   * Fail-closed: a linha de lifecycle precisa ser desta entrega e do modo
   * motoboy (esta superficie nao cancela corrida de passageiro), e o sucesso
   * so e afirmado quando a transicao devolve `success: true` estrito para o
   * mesmo id e o estado de destino pedido. Qualquer retorno fora disso e
   * erro, nunca "entrega encerrada".
   */
  static async cancelOperational(rideId: string, reason: string): Promise<void> {
    const targetRideId = requireRideId(rideId);
    const ride = await RideOperationalContextReadService.getLifecycle(targetRideId);
    if (!ride?.status) {
      throw new Error("Entrega nao encontrada");
    }
    if (ride.id !== targetRideId) {
      throw new Error("Entrega retornada nao corresponde a entrega solicitada");
    }
    if (ride.ride_mode !== "motoboy") {
      throw new Error("Cancelamento operacional admin exige entrega motoboy");
    }

    const currentState = ride.status as RideState;
    const targetState = resolveAdminCancellationTarget(currentState);
    if (!targetState) {
      throw new Error(
        `Entrega nao pode ser encerrada por cancelamento operacional no estado ${currentState}`,
      );
    }

    const provenReason =
      typeof reason === "string" && reason.trim() !== ""
        ? reason.trim()
        : "Cancelamento operacional";
    const result: unknown = await RideOperationalService.transitionTo(
      targetRideId,
      targetState,
      "system",
      `Intervencao administrativa: ${provenReason}`,
    );

    if (!isRecord(result) || result.success !== true) {
      const detail =
        isRecord(result) && typeof result.error === "string" && result.error.trim() !== ""
          ? result.error
          : "Cancelamento operacional nao aplicado";
      throw new Error(detail);
    }
    if (
      result.rideId !== targetRideId ||
      result.toState !== targetState ||
      result.newState !== targetState
    ) {
      throw new Error(
        "Cancelamento operacional nao confirmado para a entrega solicitada",
      );
    }
  }

  /**
   * Reencaminha uma entrega pelo command admin atomico. A autoridade e
   * revalidada no broker; o banco libera o motorista, encerra ofertas pendentes,
   * restaura searching_driver e grava audit na mesma transacao.
   *
   * Fail-closed: o sucesso so e afirmado quando o broker devolve
   * `success: true` estrito para o mesmo `ride_id`, saindo de um estado
   * elegivel e chegando em `searching_driver` (contrato do command atomico).
   * Sucesso de outra entrega ou sem prova de estado e erro, nunca
   * "reencaminhado".
   */
  static async redispatch(rideId: string): Promise<void> {
    const targetRideId = requireRideId(rideId);
    const result: unknown = await MobilityRpcService.adminRedispatch(
      targetRideId,
      "Reencaminhamento manual pelo admin",
    );

    if (!isRecord(result) || result.success !== true) {
      const detail =
        isRecord(result) && typeof result.reason === "string" && result.reason.trim() !== ""
          ? `: ${result.reason}`
          : "";
      throw new Error(`Redispatch nao aplicado${detail}`);
    }
    if (
      result.ride_id !== targetRideId ||
      result.to_state !== RIDE_STATE.SEARCHING_DRIVER ||
      (result.from_state !== RIDE_STATE.DRIVER_ASSIGNED &&
        result.from_state !== RIDE_STATE.DRIVER_ACCEPTED)
    ) {
      throw new Error("Redispatch nao confirmado para a entrega solicitada");
    }
  }
}
