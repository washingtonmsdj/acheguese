import { getServiceModeById } from '@/core/business/constants';

/**
 * Modos de atendimento provados para a página pública (onda333a).
 *
 * Ausência não é presencial: lista ausente/vazia/só com valores fora do
 * catálogo SSOT devolve [] declarado (a seção exibe "não informadas"),
 * nunca ['presencial'] inventado. Rótulo/caixa canonizam para o id do
 * SSOT (senão a legenda caía no default presencial) e desconhecidos são
 * descartados antes do corte de exibição, sem comer vaga de modo provado.
 */
export function resolveEmpresaServiceModes(
  modos: readonly string[] | null | undefined,
): string[] {
  if (!modos) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of modos) {
    if (typeof entry !== 'string') continue;
    const mode = getServiceModeById(entry);
    if (!mode || seen.has(mode.id)) continue;
    seen.add(mode.id);
    result.push(mode.id);
  }
  return result;
}

/** Legenda só para modo provado do catálogo; desconhecido não ganha texto. */
export function getEmpresaServiceModeCaption(modeId: string): string | null {
  switch (modeId) {
    case 'delivery':
      return 'Taxa e prazo sob consulta';
    case 'retirada':
      return 'Retire no local';
    case 'consumo_local':
      return 'Ambiente climatizado';
    case 'domicilio':
      return 'Profissional vai até você';
    case 'online':
      return 'Atendimento remoto';
    case 'presencial':
      return 'Atendimento presencial';
    default:
      return null;
  }
}
