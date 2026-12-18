/**
 * Janela de datas da solicitação de campanha (SSOT).
 *
 * Data só-dia (input type=date do gestor) é dia de calendário local,
 * inclusivo nas duas pontas. Meia-noite UTC fazia a campanha começar na
 * véspera à noite no Brasil, exibir o dia anterior na lista do gestor e
 * rejeitar no RPC (ends_at <= starts_at) a campanha de um dia. A entrega
 * é starts_at <= agora < ends_at, então o fim inclusivo vira a meia-noite
 * local do dia seguinte. Instante ISO completo mantém semântica de instante.
 */

function parseCalendarDay(
  value: string,
  fieldName: string,
): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(year, month - 1, day);
  // 2026-02-31 rolaria para 03/03 em silêncio: data inexistente é erro.
  if (
    probe.getFullYear() !== year ||
    probe.getMonth() !== month - 1 ||
    probe.getDate() !== day
  ) {
    throw new Error(`${fieldName} invalido.`);
  }
  return { year, month, day };
}

export function normalizeAdCampaignDate(
  value: string,
  fieldName: string,
  boundary: "start" | "end",
): string {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 40) {
    throw new Error(
      trimmed ? `${fieldName} excede 40 caracteres.` : `${fieldName} e obrigatorio.`,
    );
  }
  const calendarDay = parseCalendarDay(trimmed, fieldName);
  if (calendarDay && /^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const date = new Date(calendarDay.year, calendarDay.month - 1, calendarDay.day);
    if (boundary === "end") date.setDate(date.getDate() + 1);
    return date.toISOString();
  }
  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`${fieldName} invalido.`);
  }
  return date.toISOString();
}

export function normalizeOptionalAdCampaignEndDate(
  value: string | null | undefined,
  startsAt: string,
): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  const endsAt = normalizeAdCampaignDate(trimmed, "Data final", "end");
  if (endsAt <= normalizeAdCampaignDate(startsAt, "Data inicial", "start")) {
    throw new Error("Data final deve ser posterior a data inicial.");
  }
  return endsAt;
}
