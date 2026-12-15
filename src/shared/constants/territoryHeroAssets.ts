/**
 * Manifesto dos heroes territoriais que existem de fato em
 * `public/territory/heroes/`.
 *
 * Antes, qualquer slug territorial virava URL por template
 * (`/territory/heroes/${slug}.jpg`), mas só os slugs abaixo têm arquivo:
 * todo outro território (bairro, cidade, grupo) pedia hero inexistente
 * (404 no LCP do portal e background quebrado em CriarEmpresa), e o
 * srcSet declarava 768w/1280w para arquivos de 640/800px reais.
 *
 * As larguras são as dimensões reais dos arquivos (conferidas pelo guard
 * `tests/architecture/public-assets-audit.test.ts` contra o cabeçalho
 * JPEG/WebP). Hero novo entra aqui junto com os dois arquivos
 * (`<slug>.jpg` + `<slug>-768.webp`); slug fora do manifesto cai no
 * fallback genérico, nunca numa URL adivinhada.
 */
export interface TerritoryHeroAsset {
  /** Largura real do `<slug>.jpg`. */
  readonly jpgWidth: number;
  /** Largura real do `<slug>-768.webp` (nem todo original tem 768px). */
  readonly webpWidth: number;
}

export const TERRITORY_HERO_ASSETS: Readonly<Record<string, TerritoryHeroAsset>> = {
  barra: { jpgWidth: 640, webpWidth: 640 },
  "chapada-do-rio-vermelho": { jpgWidth: 800, webpWidth: 768 },
  "complexo-do-nordeste-de-amaralina": { jpgWidth: 800, webpWidth: 768 },
  "nordeste-de-amaralina": { jpgWidth: 800, webpWidth: 768 },
  ondina: { jpgWidth: 640, webpWidth: 640 },
  pituba: { jpgWidth: 640, webpWidth: 640 },
  "rio-vermelho": { jpgWidth: 640, webpWidth: 640 },
  salvador: { jpgWidth: 1280, webpWidth: 768 },
  "santa-cruz": { jpgWidth: 800, webpWidth: 768 },
  stiep: { jpgWidth: 640, webpWidth: 640 },
  "vale-das-pedrinhas": { jpgWidth: 800, webpWidth: 768 },
};

export interface TerritoryHeroImage {
  src: string;
  srcSet: string;
}

/**
 * Hero do slug, ou `null` quando não há arquivo para ele.
 * O srcSet usa as larguras reais; quando jpg e webp têm a mesma
 * largura, o candidato único é o webp (menor), sem descritor duplicado.
 */
export function getTerritoryHeroImage(
  slug: string | null | undefined,
): TerritoryHeroImage | null {
  if (!slug) return null;
  const asset = TERRITORY_HERO_ASSETS[slug];
  if (!asset) return null;
  const jpg = `/territory/heroes/${slug}.jpg`;
  const webp = `/territory/heroes/${slug}-768.webp`;
  if (asset.webpWidth >= asset.jpgWidth) {
    return { src: webp, srcSet: `${webp} ${asset.webpWidth}w` };
  }
  return {
    src: jpg,
    srcSet: `${webp} ${asset.webpWidth}w, ${jpg} ${asset.jpgWidth}w`,
  };
}
