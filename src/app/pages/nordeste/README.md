# Portal do Complexo — estrutura de territórios

Hoje o portal serve **um** território: o Complexo do Nordeste de Amaralina (4 bairros). A estrutura já
prevê a expansão: **bairros → Salvador → Bahia → Brasil**. Nada na interface deve assumir que "o
território" é sempre o Complexo.

## Peças (fonte única de cada coisa)

| Arquivo | Dono de |
| --- | --- |
| `territoryRegistry.ts` | Hierarquia (`pais > estado > cidade > territorio > bairro`), status `ativo`/`planejado`, `ACTIVE_TERRITORY`, `territoryPath()` |
| `territoryContent.ts` | Pacotes de conteúdo por território (`CONTENT_PACKS`), `getContentPack()`, atalhos do território ativo (`BUSINESSES`, `PLACES`, `HOOD_LABELS`…) |
| `territoryData.ts` | **Gerado**, dados verificados do Complexo. Não importar direto; só `territoryContent.ts` o lê |
| `gastronomyBridge.ts` | Tradução cardápio do portal ↔ contratos do motor de Gastronomia |
| `foodCatalog.ts` | Lugares de comer, categorias (com culinária do motor), slugs, filtros |
| `territoryMeta.ts` | Nomes de exibição do território ativo (`COMMUNITY_NAME`, `CITY`…), derivados do registro |
| `areas.ts` | Áreas do portal (`AREAS`), `areaPath()` e as URLs oficiais |
| `../../routes/sections/nordesteRoutes.tsx` | Rotas do portal |

## URLs

- Território ativo (Complexo): alias curto na raiz — `/`, `/gastronomia`, `/gastronomia/<slug>`…
- Qualquer território: URL canônica do roteamento público — `/ba/salvador/<slug>/<área>`; estado `/ba`; país `/br`.
- `areaPath(slug, params, territoryId?)` escolhe sozinho. Quando um segundo território ficar ativo, o alias da raiz continua apontando para o território de lançamento e os demais ganham as rotas canônicas.

## Como adicionar um território (ex.: um novo bairro, ou Salvador)

1. `territoryRegistry.ts`: o nó já existe como `planejado`? Mude para `ativo`. Se não existe, adicione (id estável, slug, pai).
2. Gere o pacote de dados do território (mesmo formato de `territoryData.ts`, com a mesma regra: só dado verificado com fonte) e registre em `CONTENT_PACKS`.
3. Registre as rotas canônicas do território em `routes/sections/nordesteRoutes.tsx` (hoje só existe o alias do território ativo).
4. Textos editoriais ainda escritos para o Complexo (leads em `AREAS`, Cultura, População, Agenda, Oportunidades) precisam de versão por território: mova-os para o pacote de conteúdo do território antes de ativar o segundo.
5. `npm run test`: `nordesteTerritory.spec.ts` garante hierarquia consistente, pacote para todo território ativo e URLs.

## Regras

- Componentes perguntam por `ACTIVE_TERRITORY`/`areaPath`, nunca por nome ou caminho literal.
- `id` é a chave estável de conteúdo, favoritos e carrinho; não muda depois de publicado.
- Dado não verificado fica vazio ("a confirmar"); território sem pacote devolve `null`, nunca dados de outro.

## Gastronomia: uma estrutura só (portal + motor do site)

O site já tinha um motor completo de Gastronomia (`modules/business/gastronomy` + `core/business`): perfil, cardápio, carrinho, checkout, pedidos, painel do lojista, entrega, avaliações, no Supabase. A união fica assim:

| Camada | Dono |
| --- | --- |
| Vitrine pública (lista, página do lugar, cardápio, sacola) | Portal: `NordesteGastronomia.tsx`, `NordesteRestaurant.tsx` |
| URL pública | Uma só: `/gastronomia` = `gastronomyPublicRoutes.home()` do motor; lugares em `/gastronomia/<slug>`; `favoritos` e `pedidos` são reservados para as telas do motor |
| Categorias | `FOOD_KINDS` (portal) com `cuisine` na taxonomia do motor (`CUISINE_TYPES`) |
| Moeda | `@/shared/utils/currency` (SSOT do projeto) |
| Cardápio, pedido, painel do lojista, entrega | Motor (core/business + módulo) |
| Tradução de cardápio | `gastronomyBridge.ts` (portal ↔ contratos do motor, ida e volta sem perda) |

Consequências:

- `GastronomyLandingPage` e `GastronomyDetailPage` do módulo (vitrine antiga, nunca roteadas no MVP) ficam **substituídas** pela vitrine do portal; continuam no repositório até a remoção ser decidida.
- Checkout, acompanhamento de pedido e favoritos do motor, quando ativados, ganham o visual do portal (mesmo shell `NordesteShell` e tokens de `NordesteGastronomia.css`), nas rotas reservadas acima.
- O módulo segue `paused` e "não certificado"; o portal não importa o módulo, só tipos e rotas do core (`core/verticals/gastronomy`, `core/business/types`).
- Sem cardápio cadastrado, o lugar continua com contato e pedido por WhatsApp.

Para ligar o motor (depois de conectar o banco):

1. Conferir tabelas, RLS e grants de `gastronomy_profiles`, menus, itens e pedidos.
2. Vincular cada lugar do portal (id do export) à empresa no motor (`business_data`): a carga abaixo já grava o vínculo em `metadata.territory_listing_id`; cadastrar cardápio de quem aderir.
3. Ativar `gastronomy` em `productModuleRegistry` e passar pela certificação do README do módulo.
4. Trocar a fonte de `getMenuById` por leitura do motor convertida com `engineToPlaceMenu`; a sacola passa a usar carrinho e checkout do motor.
5. Rotear `/gastronomia/favoritos` e `/gastronomia/pedidos/:id` com as telas do motor dentro do shell do portal.

## Levar as empresas do portal para o banco

O portal mostra as empresas a partir de `territoryData.ts`; busca, mapa e `/empresas` leem o banco. `tools/seeds/territory-directory-load.ts` gera, a partir do mesmo arquivo, o SQL que inclui no banco as que faltam:

```
npx tsx tools/seeds/territory-directory-load.ts --custody-email=<conta do diretório> --out=<fora do repositório>.sql
```

- O programa só escreve o arquivo. Quem aplica no banco revisa antes; a carga roda inteira ou não roda.
- `--custody-email` é uma conta própria do diretório, nunca a conta pessoal de alguém: ela guarda as empresas até o dono assumir.
- Rodar de novo inclui só as novas. Empresa já carregada, assumida ou editada não é tocada.
- Horário, nota, WhatsApp e ponto no mapa não vêm do levantamento e ficam vazios.
- Quem só atende a região (`complexo`) não entra, porque toda empresa do banco pertence a um bairro.
- Cadastro cujo nome é o nome civil completo do titular não é publicado nem carregado (ids em `nordesteTerritory.spec.ts`).

Na página da empresa sem responsável aparece "É dono daqui?". O pedido cai em `/admin/reivindicacoes`; aprovar passa a página para a conta do dono.
