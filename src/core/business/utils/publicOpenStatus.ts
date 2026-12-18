/**
<<<<<<< ours
 * SSOT do status público aberto/fechado do detalhe da empresa.
 *
 * O snapshot público deriva `open` só do horário regular: ele não prova
 * ausência de fechamento temporário. Enquanto a configuração operacional
 * (fechamento temporário) e o status RPC não forem confirmados, o estado
 * é desconhecido — nunca "Aberto agora" por padrão. Erro/pendência da
 * consulta não equivale a empresa aberta (erro ≠ vazio).
=======
 * Status público aberto/fechado do detalhe da empresa (onda 295A).
 *
 * Contrato erro≠aberto: o snapshot traz um status-base, mas o fechamento
 * temporário e o status RPC são confirmados em leituras separadas. Enquanto
 * uma leitura necessária não provou o resultado (carregando ou erro), o
 * status é desconhecido (`open: null`) — nunca "Aberto agora" por omissão.
>>>>>>> theirs
 */

export interface PublicOpenStatus {
  readonly open: boolean | null;
  readonly todayHours: string | null;
<<<<<<< ours
  /** true quando aberto/fechado não pôde ser confirmado (pendente/erro). */
  readonly unknown?: boolean;
}

export type BusinessHoursCheckState =
  | "pending"
  | "error"
  | "ready"
  | "unavailable";

export interface PublicOpenStatusInput {
  readonly base: PublicOpenStatus;
  readonly hasOpeningHours: boolean;
  readonly operationConfig: {
    readonly is_temporarily_closed?: boolean | null;
    readonly temporarily_closed_until?: string | null;
    readonly temporarily_closed_reason?: string | null;
  } | null;
  readonly businessHoursStatus: {
    readonly isOpen: boolean | null;
    readonly nextOpening?: { readonly opens_at?: string | null } | null;
  } | null;
  readonly checkState: BusinessHoursCheckState;
  readonly now?: number;
}

export function resolvePublicOpenStatus(
  input: PublicOpenStatusInput,
): PublicOpenStatus {
  const { base, operationConfig, businessHoursStatus, checkState } = input;
  const now = input.now ?? Date.now();

  const temporaryClosureActive = Boolean(
    operationConfig?.is_temporarily_closed &&
      (!operationConfig.temporarily_closed_until ||
        new Date(operationConfig.temporarily_closed_until).getTime() > now),
  );
  if (temporaryClosureActive) {
    return {
      open: false,
      todayHours:
        operationConfig?.temporarily_closed_reason ||
        "Fechado temporariamente",
    };
  }

  // Fechado pelo horário regular é fato mesmo se a outra consulta falhou:
  // fechamento temporário não reabre empresa fora do expediente.
  if (input.hasOpeningHours && businessHoursStatus?.isOpen === false) {
    const nextOpeningLabel = businessHoursStatus.nextOpening?.opens_at
      ? `Próxima abertura às ${businessHoursStatus.nextOpening.opens_at.slice(0, 5)}`
      : null;
    if (base.todayHours || nextOpeningLabel) {
      return {
        open: false,
        todayHours: base.todayHours || nextOpeningLabel,
      };
    }
    if (checkState === "ready") return base;
  }

  if (checkState !== "ready") {
    return { open: null, todayHours: base.todayHours, unknown: true };
  }

  if (!input.hasOpeningHours || !businessHoursStatus) {
    return base;
  }

  return { open: businessHoursStatus.isOpen, todayHours: base.todayHours };
}

export function getPublicOpenStatusLabel(
  status: PublicOpenStatus,
  closedLabel = "Fechado agora",
): string {
  if (status.unknown) return "Status não confirmado";
  if (status.open === true) return "Aberto agora";
  if (status.open === false) return closedLabel;
  return "Horário não informado";
=======
}

export interface TemporaryClosureState {
  readonly is_temporarily_closed?: boolean | null;
  readonly temporarily_closed_reason?: string | null;
  readonly temporarily_closed_until?: string | null;
}

export interface PublicBusinessStatusState {
  readonly isOpen: boolean;
  readonly nextOpening: { readonly opens_at: string } | null;
}

export interface ResolvePublicOpenStatusInput {
  readonly base: PublicOpenStatus;
  /** Config operacional lida; `null` com `operationKnown` = sem config provado. */
  readonly operationConfig: TemporaryClosureState | null;
  /** A leitura da config operacional concluiu sem erro. */
  readonly operationKnown: boolean;
  readonly status: PublicBusinessStatusState | null;
  /** A leitura do status RPC concluiu sem erro. */
  readonly statusKnown: boolean;
  readonly hasOpeningHours: boolean;
  readonly now?: number;
}

/**
 * Fechamento temporário ativo. Data final ilegível não prova expiração:
 * fail-closed, o fechamento continua valendo até uma data válida passar.
 */
export function isTemporaryClosureActive(
  config: TemporaryClosureState | null | undefined,
  now: number = Date.now(),
): boolean {
  if (!config?.is_temporarily_closed) return false;
  if (!config.temporarily_closed_until) return true;
  const until = new Date(config.temporarily_closed_until).getTime();
  return !Number.isFinite(until) || until > now;
}

export function resolvePublicOpenStatus(
  input: ResolvePublicOpenStatusInput,
): PublicOpenStatus {
  const { base, operationConfig, operationKnown, status, statusKnown } = input;

  if (isTemporaryClosureActive(operationConfig, input.now)) {
    return {
      open: false,
      todayHours:
        operationConfig?.temporarily_closed_reason || "Fechado temporariamente",
    };
  }

  // Sem provar a config, um fechamento temporário pode estar ativo:
  // o status-base do snapshot não autoriza afirmar "aberto".
  if (!operationKnown) {
    return { open: null, todayHours: base.todayHours };
  }

  if (!input.hasOpeningHours) return base;

  if (!statusKnown || !status) {
    return { open: null, todayHours: base.todayHours };
  }

  const nextOpeningLabel =
    !status.isOpen && status.nextOpening?.opens_at
      ? `Próxima abertura às ${status.nextOpening.opens_at.slice(0, 5)}`
      : null;

  // O RPC provou fechado: nunca recair no status-base, mesmo sem rótulo
  // de horário para exibir.
  return {
    open: status.isOpen,
    todayHours: base.todayHours || nextOpeningLabel,
  };
}

export function publicOpenStatusLabel(status: PublicOpenStatus): string {
  if (status.open === true) return "Aberto agora";
  if (status.open === false) return "Fechado agora";
  return status.todayHours ? "Horário não confirmado" : "Horário não informado";
>>>>>>> theirs
}
