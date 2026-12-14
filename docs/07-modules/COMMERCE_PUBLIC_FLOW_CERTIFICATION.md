# Comércio — certificação do fluxo público (T4 da #50, offline)

Estado em 2026-12-14, aceite **offline**. Aceite live depende de #660/#305.

## Fronteira delimitada

| Recorte | Superfície | Dono do código | Estado |
|---|---|---|---|
| Comércio (diretório) | `/comercio` (+ `?grupo=`, `?bairro=`, busca) | `NordesteAreaPage` → `BusinessDirectory` (`src/app/pages/NordesteDirectory.tsx`), dado verificado do export territorial (`nordeste/territoryContent.ts` → `BUSINESSES`) | ativo (`business` no `productModuleRegistry`) |
| Gastronomia | `/gastronomia`, `/gastronomia/:slug` | vitrine Nordeste + motor via `engineMenu`/`gastronomyBridge` (ver `GASTRONOMY_PUBLIC_FLOW_CERTIFICATION.md`) | ativo, depende de `business` |
| Educação | `/educacao` (módulo) | `src/modules/business/education` + `core/education` | **pausado** — portal não serve; não ativar sem decisão do dono |
| Gestão da empresa | `/central/empresas/**` | `businessManagementRoutes` + Central | autenticado, fora do runtime público |

Grupo `comer` e grupo `educacao` dentro do diretório são **recortes de
categoria** do comércio (a empresa aparece no diretório com contato), não as
superfícies de gastronomia (cardápio/carrinho/pedido) nem do módulo educação
(programas/leads). A separação página-empresa × gastronomia já é travada por
`businessGastronomySeparation.spec.ts`.

## Fluxo diretório → empresa → contato

1. `/comercio` lista `BUSINESSES` (export territorial verificado, com data de
   exportação exibida), paginado de 12 em 12.
2. Busca sem acento por nome/categoria/grupo/endereço + filtro de bairro
   (empresa do Complexo inteiro aparece em qualquer bairro) + filtro de
   grupo — lógica pura em `filterBusinesses` (`nordeste/directoryUtils.ts`),
   travada por `commercePublicFlow.spec.ts`.
3. Card da empresa mostra categoria, bairro e endereço; contato só aparece
   com dado verificado (`businessContactHrefs`): telefone `tel:+55…`,
   Instagram e site em nova aba. Sem contato verificado, o card declara
   "Contato ainda não verificado" — nenhum canal é inventado.
4. Estado vazio declara ausência e aponta `/contato` para indicação.

Não há página de detalhe própria do diretório: o card é o destino público.
Detalhe institucional de empresa do motor (`EmpresaDetailLandingPage`) é
outra superfície, fora do portal.

## Role gates da Central

- `/comercio` é rota pública (`isPublicRuntimeRoute`), sem autenticação.
- Gestão é `/central/empresas` (lista, nova, `:id`, editar, fotos, horários,
  localização, catálogo, dados, configurações, pedidos) via
  `centralRoutes.empresas`/`businessManagementRoutes`, sob `/central`, que
  exige autenticação pré-contexto (`requiresPreContextAuthentication`).
- Verticais penduram na mesma empresa: `/central/empresas/:id/gastronomia/**`
  e `/central/empresas/:id/educacao/**` — mesma identidade de empresa, gates
  de módulo próprios (educação pausada no lifecycle público).

## Prova offline

`src/app/pages/__tests__/commercePublicFlow.spec.ts`: filtro combinado,
fronteira comer/educação × lifecycle, contato verificado, rota pública ×
Central autenticada.

## Não afirmado

- Aceite live (dado real do banco, RLS, smoke autenticado da Central) só
  após #660 certificada e #305 estável.
- E2E fixture próprio de `/comercio` ainda não existe; entra com o gate por
  módulo (T5 da #50).
