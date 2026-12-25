import {
  WEEK_DAYS,
  getWeekDayLabel,
  indexToWeekDay,
} from "@/core/business/constants/weekDays";
import type { BusinessExtended } from "@/modules/business/company/sections/types";
import { getRecordValue } from "@/shared/utils/recordLookup";

type OpeningHours = NonNullable<BusinessExtended["horario_funcionamento"]>;

/** A semana inteira, com hoje em destaque. Dia sem dado não vira "fechado". */
export function BusinessWeekHours({ hours }: { hours: OpeningHours }) {
  const today = indexToWeekDay(new Date().getDay());

  return (
    <dl className="bd-week">
      {WEEK_DAYS.map((day) => {
        const entry = getRecordValue(hours, day);
        const isToday = day === today;
        return (
          <div key={day} data-today={isToday || undefined}>
            <dt>
              {getWeekDayLabel(day)}
              {isToday ? <span>hoje</span> : null}
            </dt>
            <dd>
              {!entry
                ? "Não informado"
                : entry.closed
                  ? "Fechado"
                  : `${entry.open} às ${entry.close}`}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
