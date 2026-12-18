/**
 * Meta de localização da empresa relacionada/próxima: só fato provado.
 *
 * As relacionadas vêm de `getSimilarBusinesses` (mesma categoria, sem
 * filtro de território) e o produtor não grava distância — só
 * `locationLabel` (bairro/cidade) quando a fonte prova. Sem distância
 * nem rótulo, a resposta honesta é ausência (`null`): nunca o nome do
 * território da empresa atual, que afirmaria uma localização alheia.
 *
 * A nota também não entra aqui: o produtor das relacionadas não traz
 * contagem de avaliações, e média sem contagem provada é reputação
 * inventada (★ 0,0 ou média stale). Por isso `NearbyBusiness` não tem
 * mais campo de nota.
 */
export function resolveRelatedBusinessLocationLabel(item: {
  readonly distance?: string | null;
  readonly locationLabel?: string | null;
}): string | null {
  const distance = item.distance?.trim();
  if (distance) return distance;
  const locationLabel = item.locationLabel?.trim();
  return locationLabel ? locationLabel : null;
}
