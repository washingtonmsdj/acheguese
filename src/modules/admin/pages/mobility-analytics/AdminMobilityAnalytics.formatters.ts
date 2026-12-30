import { formatBrl } from "@/shared/utils/currency";
import { formatDayLabel, isCompletedValue } from "./AdminMobilityAnalytics.model";

/** Data fora do formato nunca vira "undefined/undefined" no eixo/tooltip. */
export const formatAnalyticsDate = (date: string) => formatDayLabel(date);

/**
 * Valor concluído impossível (negativo, NaN, fração de centavo) é
 * ausência declarada — nunca "-R$ ..." nem o RangeError do formatBrl
 * derrubando o painel.
 */
export const formatAnalyticsCurrency = (value: number) =>
  isCompletedValue(value) ? formatBrl(value) : "Valor indisponível";
