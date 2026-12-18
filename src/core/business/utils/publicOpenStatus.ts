/**
 * SSOT do status público aberto/fechado do detalhe da empresa.
 *
 * O snapshot público deriva `open` só do horário regular: ele não prova
 * ausência de fechamento temporário. Enquanto a configuração operacional
 * (fechamento temporário) e o status RPC não forem confirmados, o estado
 * é desconhecido — nunca "Aberto agora" por padrão. Erro/pendência da
 * consulta não equivale a empresa aberta (erro ≠ vazio).
 */

export interface PublicOpenStatus {
  readonly open: boolean | null;
  readonly todayHours: string | null;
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
}
