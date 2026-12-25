export const communityFeedQueryKeys = {
  root: ["community-feed"] as const,
  // O tamanho da página faz parte da identidade da lista: páginas/cursor de
  // um limite não servem para outro (overview 6/12 × feed 20 no mesmo
  // território colidiam no mesmo cache).
  // Viewer também entra (339B): a página carrega is_liked/is_saved do
  // perfil ativo; trocar de perfil não serve o estado do anterior.
  list: (
    locationScope: string,
    territoryKey: string,
    limit: number,
    viewerProfileId: string,
  ) =>
    ["community-feed", locationScope, territoryKey, limit, viewerProfileId] as const,
} as const;
