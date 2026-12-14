# Gastronomia — certificação offline do fluxo público (T2, #50)

Data: 2026-12-14. Escopo: aceite **offline** da T2. Aceite live (pedido/checkout
contra backend real) continua bloqueado por #660/#649 e não é afirmado aqui.

## Implementação canônica vs duplicata

Há duas implementações de gastronomia no repo e elas **não** concorrem pela
mesma URL:

| Camada | Onde | Papel hoje |
|---|---|---|
| Vitrine do portal | `src/app/pages/NordesteGastronomia.tsx`, `NordesteRestaurant.tsx`, `src/app/pages/nordeste/*` | **Superfície pública canônica** de `/gastronomia` e `/gastronomia/:slug` (decisão do dono 2026-12-13: o portal é a verdade). |
| Motor | `src/core/business/*` (queries/tipos) + `src/modules/business/gastronomy/*` (páginas/painel/checkout do módulo) | Fonte de cardápio/pedido/painel do lojista. Não serve a URL pública do portal; entra na vitrine só via ponte, quando houver vínculo verificado. |

A ponte é deliberada e travada por spec (`gastronomyBridge.spec.ts`,
`engineMenu.spec.ts`, `gastronomyUnification.spec.ts`,
`businessGastronomySeparation.spec.ts`): a vitrine importa **só tipos** do
core, o cardápio do motor é lido por import dinâmico e convertido por
`engineToPlaceMenu`. `GastronomyLandingPage`/`GastronomyDetailPage` do módulo
não são montadas nas rotas do portal (`nordesteRoutes.tsx` monta
`NordesteAreaPage`/`NordesteRestaurant`).

## Mapa rota → página → serviço → tabela

| Rota | Página | Serviço/dado | Tabela/fonte |
|---|---|---|---|
| `/gastronomia` | `NordesteAreaPage` → `GastronomyPage` (`NordesteGastronomia.tsx`) | `foodCatalog.filterFood` sobre `FOOD_PLACES` | Export territorial versionado (`territoryContent.ts`), sem rede |
| `/gastronomia/:slug` | `NordesteRestaurant.tsx` | `findPlaceBySlug`, `getMenu` (portal), `loadEngineMenu` (motor, se vinculado) | `foodMenus.MENUS` (hoje `{}` em produção; demo só DEV) ou motor via `getPublicMenuCatalog` |
| Cardápio do motor | — | `engineMenu.loadEngineMenu` → `core/business/services/menu.queries.getPublicMenuCatalog` → `gastronomyBridge.engineToPlaceMenu` | `business_data`, `gastronomy_profiles`, `menus`, `menu_categories`, `menu_items`, `menu_item_variants`, `menu_item_addons`, `menu_promotions` |
| Carrinho/pedido da vitrine | `NordesteRestaurant.tsx` | `nordeste/useCart.ts` (`resolveLine`, `buildOrderText`) | `localStorage` por estabelecimento; pedido sai por WhatsApp, sem escrita no banco |

Pré-condições reais do cardápio do motor aparecer: módulo `gastronomy` ativo
(está, desde o portal) **e** vínculo verificado em `ENGINE_MENU_LINKS`
(hoje vazio). Sem vínculo, nada é buscado e o detalhe mostra contato — é o
estado atual de produção, não um erro.

## Estados provados offline

Spec: `src/app/pages/__tests__/gastronomyPublicFlow.spec.ts` (fixture do
motor pela injeção de dependência real de `loadEngineMenu`; conversão e
carrinho são os de produção, sem mock de contrato).

- **Lista → detalhe:** filtro lista lugares reais do export; `placePath` e
  `findPlaceBySlug` fecham o ciclo slug→detalhe.
- **Empty:** busca sem resultado = lista vazia; slug inexistente = `null`
  (a página redireciona para `/gastronomia`); `MENUS` vazio em produção =
  detalhe sem cardápio, só contato.
- **Cardápio → carrinho:** catálogo do motor converte (centavos, taxa,
  pagamentos), item indisponível não aparece, grupo obrigatório de variante
  bloqueia sem escolha, linha resolve com total exato.
- **Error:** falha de leitura do motor devolve `null` e a página continua
  com contato; sem vínculo verificado nenhuma busca é feita.
- **Auth:** `/gastronomia` e `/gastronomia/:slug` públicos;
  `/gastronomia/favoritos` e `/gastronomia/pedidos` exigem autenticação.

## O que falta para o aceite live (não afirmado)

1. #660 certificada (linhagem de migrações) e #649 (idempotência) em produção.
2. Primeiro vínculo real em `ENGINE_MENU_LINKS` conferido com o lojista.
3. Smoke autenticado lista→detalhe→cardápio→pedido contra backend real,
   registrado na #50.
