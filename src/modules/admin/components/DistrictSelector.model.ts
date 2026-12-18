/**
 * Partição honesta da seleção de bairros: selecionados que não estão na
 * lista ativa lida (ex.: bairro desativado depois de vinculado ao grupo)
 * são declarados, nunca removidos em silêncio.
 */
export function partitionSelectedDistricts(
  selectedDistricts: string[],
  districts: Array<{ id: string }>,
): { available: string[]; unavailable: string[] } {
  const validIds = new Set(districts.map((district) => district.id));
  const available: string[] = [];
  const unavailable: string[] = [];
  for (const id of new Set(selectedDistricts)) {
    (validIds.has(id) ? available : unavailable).push(id);
  }
  return { available, unavailable };
}
