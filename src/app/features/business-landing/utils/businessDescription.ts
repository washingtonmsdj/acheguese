/**
 * Descrição pública da empresa: só o texto provado do cadastro.
 * Ausência (vazia/só espaços/nula) é ausência — nunca vira afirmação
 * inventada de atendimento ativo no card da listagem.
 */
export function resolveBusinessDescription(
  description: string | null | undefined,
): string | null {
  const proven = description?.trim();
  return proven ? proven : null;
}
