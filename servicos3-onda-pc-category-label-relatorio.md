# Serviços-3 — onda-pc (13/12/2026, reposição da Serviços-2 das 06:56)

Base: `32bb92e` (HEAD atual do clone; SSOT lida antes de começar). Sem commit/push, sem uso do PC (SSOT: entrega local em patch + relatório). Candidato herdado do relatório `servicos2-onda-pc-accepting-clients-relatorio.md`: cards exibiam `pro.category` cru (id, ex.: `tecnico_celular`) em vez de `getServiceCategoryLabel(...)`.

## Auditoria (grep escopado em `src/modules/professionals`, `src/app/pages/BuscaPage.tsx`, `src/core/ai`)

Exibição do id cru ao usuário, corrigida nesta frente (4 consumidores):

- `ServiceCard.tsx` (listagem de Serviços): `<p>{professional.category}</p>` visível + `aria-label` com o id cru.
- `ServicosLandingPage.tsx` → `ProfessionalCard`: `<p>{pro.category}</p>` visível + `aria-label` com o id cru (a página já importava o helper, usado só no filtro da linha 551).
- `BuscaPage.tsx` → `ProfessionalResultCard`: `<span>{professional.category}</span>` visível no resultado de busca de profissional.
- `SearchServicesActionHandler.ts` (busca por IA): `subtitle: professional.category` no item de resultado de serviço.

Fora do defeito (verificado, não tocado): `TopRatedCard`/`TopRatedSection` e `ProfessionalHeader` exibem `service` (subcategoria), não `category`; `getServiceCategoryIcon(...)` continua recebendo o id (correto — ícone/filtro usam o id, só o texto muda).

## Defeito provado (vermelho-antes)

Spec nova `tests/regression/services-category-label-onda-pc.test.ts` na base limpa: **4 failed / 2 passed** (os 2 que passam são os testes do próprio helper; os 4 consumidores falham).

## Correção na raiz

Nos 4 consumidores, o texto exibido passa por `getServiceCategoryLabel(...)` (helper existente em `professionalCategories.ts`, mesma fonte dos nomes do filtro/`SERVICE_CATEGORY_OPTIONS`): ex. `tecnico_celular` → "Técnico", `saude` → "Saúde"; id desconhecido passa intacto e `null` vira `""` (comportamento do próprio helper, sem default novo). O campo `category` do view-model **não** foi alterado — ele é id de filtro/ícone; a localização é só na apresentação, como já faziam `CadastrarServicoReview` e o filtro da landing.

- `ServiceCard.tsx`: import do helper + `const categoryLabel = …` usado no `aria-label` e no `<p>`.
- `ServicosLandingPage.tsx`: `const categoryLabel = …` no `ProfessionalCard`, usado no `aria-label` e no `<p>` (helper já importado).
- `BuscaPage.tsx`: import do helper + rótulo no `ProfessionalResultCard`.
- `SearchServicesActionHandler.ts`: import do helper + `subtitle: getServiceCategoryLabel(professional.category)`.

## Provas

- Verde: spec nova **6/6** + vizinha `tests/ssot-services-creation-chrome-visual.test.ts` **3/3**; regressão dirigida: `mvp-core-module-boundary` **22/22**, `search-ssot` **10/10**, `searchServicesActionHandler.spec` **1/1** (vitest só nos arquivos alvo, timeout 280s, worktree própria; `node_modules` emprestado por symlink da worktree irmã `servicos4-wt` na mesma base e removido depois).
- Vermelho pré-existente (não é desta frente): `tests/architecture/public-search-real-data-boundary.test.ts` falha 1/3 **também na base limpa `32bb92e`** (espera a string `"professional",` em `BuscaPage.tsx`, ausente na base) — confirmado com `git stash` na worktree; registrado para a lane de integração/arquitetura.
- Apply-check (SSOT): patch aplica limpo na base `32bb92e` a partir da raiz, 5 arquivos **byte a byte idênticos** (`cmp`), spec **6/6 verde na árvore aplicada**.
- Nenhum `vitest`/`vite`/`tsc` de projeto inteiro deixado rodando; worktrees da lane removidas ao fechar. Worktree criada dentro do workspace (não em `/tmp`, que segue a ~89% de 512 MB), com `TMPDIR` local.

## Entrega

- Patch: `servicos3-onda-pc-category-label.patch` (4 arquivos de produto + 1 spec nova)
- Relatório: este arquivo

## Nota para a lane de integração (sobreposição com servicos/servicos2)

- Este patch toca `ServiceCard.tsx` (import, `categoryLabel` ~linha 39, `aria-label` e `<p>` da categoria) e `ServicosLandingPage.tsx` (`ProfessionalCard`), os mesmos arquivos dos patches `servicos-onda-pc-verified-badge.patch` (selo `is_verified`) e `servicos2-onda-pc-accepting-clients.patch` (`isAccepting` + view-model).
- **Prova de empilhamento executada nesta frente:** sobre a árvore com este patch aplicado, `git apply` do verified-badge e do accepting-clients passou limpo nos dois (nesta ordem), e as 3 specs juntas rodaram **14/14 verde** na árvore empilhada. Trechos distintos, sem conflito textual; a integração pode aplicar os três em qualquer ordem razoável, mas a ordem provada foi: servicos3 → servicos (verified) → servicos2 (accepting).

## Próximos candidatos (não tocados)

- Fallback cru de `service` no view-model: `mapProfessionalToItem`/`mapProfessionalToDetailView` fazem `service: subcategory || category` — sem subcategoria, `TopRatedCard` e `ProfessionalHeader` exibem o id cru (ex.: `tecnico_celular`). Decidir se o fallback vira `getServiceCategoryLabel(category)` no view-model (toca os dois mappers e os consumidores de `service`).
- `ProfissionalPublicPage.tsx` exibe `profile.service_category ?? service_subcategory` cru (linhas 69/119/137/418) — fonte é outro campo (`service_category` do perfil público, não o `Professional.category`); auditar se ali o valor gravado é id ou rótulo antes de aplicar o helper.
- Cards de **empresas** com o mesmo padrão fora desta lane: `BusinessCard.tsx`/`TopBusinessCard.tsx` exibem `business.category` cru (domínio de empresas tem o seu `getBusinessCategoryLabel`, já usado em `TerritoryBusinessDirectory`/`TerritoryPortalPage`) — candidato para a lane de Empresas.

## Ressalvas

- Base usada foi o HEAD vivo `32bb92e`, não o `465e1d6` citado na SSOT (mesma ressalva das frentes vizinhas do dia).
- A falha pré-existente de `public-search-real-data-boundary` fica registrada acima; não foi corrigida aqui por ser de outra área (fronteira da busca pública × prontidão territorial).
