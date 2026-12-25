/**
 * Regras puras do formulário/listagem de anúncios da empresa
 * (BusinessAdsPage). Sem I/O: a página decide o feedback, aqui só
 * mora a verdade de data/janela para ser provada isolada.
 */

/**
 * Hoje no fuso local do gestor, formato do <input type="date">.
 * `toISOString()` é UTC: à noite em America/Sao_Paulo já é amanhã
 * em UTC e a campanha nascia começando no dia seguinte.
 */
export function todayInputValue(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const DATE_INPUT_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Janela de exibição válida ou mensagem do problema. Fim vazio é
 * campanha sem data final (contrato do serviço); fim antes do
 * início nunca é janela — antes ia direto ao RPC e a campanha
 * nascia encerrada sem o gestor ver.
 */
export function validateAdWindow(
  startsAt: string,
  endsAt: string,
): string | null {
  if (!DATE_INPUT_PATTERN.test(startsAt)) {
    return "Informe a data de início da campanha.";
  }
  if (!endsAt) return null;
  if (!DATE_INPUT_PATTERN.test(endsAt)) {
    return "Informe uma data final válida ou deixe em branco.";
  }
  if (endsAt < startsAt) {
    return "A data final não pode ser anterior à data de início.";
  }
  return null;
}

/**
 * Data registrada da campanha para exibição. Valor inválido vindo
 * do servidor não derruba a listagem (Intl.format lança RangeError
 * em Invalid Date) nem vira data inventada: declara o problema.
 */
export function formatCampaignDate(
  value: string | null,
  labels: { missing?: string; invalid?: string } = {},
): string {
  if (!value) return labels.missing ?? "Sem data registrada";
  const date = new Date(value);
  if (Number.isNaN(date.getTime()))
    return labels.invalid ?? "Data inválida registrada";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}
