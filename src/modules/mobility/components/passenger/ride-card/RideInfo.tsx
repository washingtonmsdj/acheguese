import { Clock, DollarSign } from "lucide-react";

import { parseFareMoney } from "@/core/mobility/services/fareMoney";
import { Badge } from "@/shared/components/ui/badge";
import { getPaymentMethodLabel } from "@/shared/types/constants";
import { formatBrl } from "@/shared/utils/currency";

interface RideInfoProps {
  departureTime?: string | null;
  price?: number | null;
  paymentMethod?: string | null;
  observation?: string | null;
}

/**
 * Saída só é fato com data+hora completas e possíveis. `new Date` sozinho
 * inventa: data sem hora vira meia-noite UTC (21h do dia anterior no
 * Brasil), "0" vira 01/01/2000 e 30/02 rola para março — tudo exibido
 * como horário oficial da corrida. Fora do contrato = ausência.
 */
const DEPARTURE_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})?$/;

function parseDeparture(value: string): Date | null {
  const match = DEPARTURE_PATTERN.exec(value.trim());
  if (!match) return null;

  const [, year, month, day, hour, minute, second] = match;
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  const daysInMonth =
    m >= 1 && m <= 12 ? new Date(Date.UTC(y, m, 0)).getUTCDate() : 0;
  if (
    d < 1 ||
    d > daysInMonth ||
    Number(hour) > 23 ||
    Number(minute) > 59 ||
    (second !== undefined && Number(second) > 59)
  ) {
    return null;
  }

  const date = new Date(value.trim());
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatDeparture(value: string): string | null {
  const date = parseDeparture(value);
  if (!date) return null;

  const pad = (n: number) => String(n).padStart(2, "0");
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) return time;

  // Corrida agendada para outro dia não pode parecer de hoje: a data
  // acompanha a hora (com ano quando o ano também difere).
  const dayMonth = `${pad(date.getDate())}/${pad(date.getMonth() + 1)}`;
  return date.getFullYear() === now.getFullYear()
    ? `${dayMonth} ${time}`
    : `${dayMonth}/${date.getFullYear()} ${time}`;
}

export const RideInfo = ({
  departureTime,
  price,
  paymentMethod,
  observation,
}: RideInfoProps) => {
  const departureTimeLabel = departureTime
    ? formatDeparture(departureTime)
    : null;
  const paymentMethodLabel = paymentMethod
    ? getPaymentMethodLabel(paymentMethod)
    : null;
  // Preço passa pelo juiz SSOT também na fronteira de exibição: NaN/∞
  // derrubavam o card inteiro (formatBrl lança) e negativo/3 casas
  // viravam valor oficial. Inválido = ausência; zero válido continua.
  const fare = parseFareMoney(price);

  const hasSummary =
    departureTimeLabel !== null || fare !== null || paymentMethodLabel !== null;

  return (
    <>
      {hasSummary ? (
        <div className="mb-4 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          {departureTimeLabel ? (
            <div className="flex items-center gap-1.5">
              <Clock
                className="h-3.5 w-3.5 text-category-mobility-text"
                aria-hidden="true"
              />
              <span>{departureTimeLabel}</span>
            </div>
          ) : null}

          {fare !== null ? (
            <div className="flex items-center gap-1.5">
              <DollarSign className="h-3.5 w-3.5 text-success" aria-hidden="true" />
              <span className="text-sm font-bold text-success">
                {formatBrl(fare)}
              </span>
            </div>
          ) : null}

          {paymentMethodLabel ? (
            <Badge
              variant="outline"
              className="rounded-full border-border bg-muted/30 px-2 text-[0.6rem] text-muted-foreground"
            >
              {paymentMethodLabel}
            </Badge>
          ) : null}
        </div>
      ) : null}

      {observation?.trim() ? (
        <div className="mb-4 rounded-xl border border-border bg-muted/30 px-3 py-2">
          <p className="text-xs italic text-muted-foreground">
            “{observation.trim()}”
          </p>
        </div>
      ) : null}
    </>
  );
};
