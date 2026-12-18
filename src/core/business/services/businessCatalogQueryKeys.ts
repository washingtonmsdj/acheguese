/**
 * Chaves de cache do catálogo da empresa (SSOT).
 *
 * Gestor e público leem dados de formatos diferentes para a mesma empresa:
 * o gestor guarda a lista de itens (produtos/serviços, inclusive inativos)
 * e o público guarda o cabeçalho da empresa. As chaves precisam ser
 * distintas — compartilhar uma só fazia a segunda tela, dentro do
 * staleTime, renderizar o dado da primeira (crash no gestor, cabeçalho
 * vazio no público).
 */
export const businessCatalogQueryKeys = {
  managerItems: (businessId: string) =>
    ["business", "catalog-items", businessId] as const,
  publicBusiness: (businessId: string) =>
    ["business", "catalog-business", businessId] as const,
};
