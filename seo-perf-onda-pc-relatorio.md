# SEO/Performance — relatório (onda-pc, 13/12/2026 ~06:52 -03)

Agente: seo-perf (reposição do despertador). SSOT lida antes de começar; relatório GIT-34 lido. Missão: fechar o trabalho não entregue da worktree `acheguese-seo-perf-wt` (loadMapLibreRuntime + 3 specs), registrado como pendente nº 3 da GIT-34.

## O que a frente interrompida tinha feito (localizado e validado)
Worktree sobre a base `32bb92e`, 4 arquivos modificados, sem patch/relatório:
- **Produto:** `loadMapLibreRuntime.ts` ganha `ensureTileHostPreconnect()` — preconnect + dns-prefetch do host de tiles (derivado da SSOT `OPENFREEMAP_TILEJSON_URL` em `mapDefaults.ts`), injetados sob demanda na 1ª carga do runtime de mapa, 1× por documento. Motivo: o `index.html` é compartilhado por todas as rotas do SPA, então preconnect estático na raiz gastaria conexão em rotas sem mapa.
- **Specs atualizadas para a fronteira vigente:** (1) `root-entry-head-resource-budget` — raiz sem host de mapa estático, aquecimento no loader; pin literal do SW `2.0.7` vira regex de formato (SW real já está em `2.0.9`); (2) `root-entry-boundary-font-performance` — logger leve via ponte `sentryClient` é import estático legítimo no bootstrap deferido (conferido: `deferredInit.ts` importa `logger` estático e `logger.ts` fala com Sentry só via `sentryClient`); o proibido passa a ser `sentry.config`/`errorTracking`/`webVitals`; (3) `territory-entry-map-progressive-performance` — sem preload de mapa no `main.tsx`, aquecimento no loader; `MapLibrePassiveRuntime` com import estático do logger (conferido na fonte, linha 16).

## Correção adicional desta frente (na raiz, mesmo teste)
- A asserção `wrapper.toContain("preloadPassiveMapLibreAdapterRuntime")` seguia vermelha: o wrapper `TerritoryEntryMap.tsx` chama **`preloadFullMapLibreAdapterRuntime`** (o mapa de entrada promove para interativo); a função passiva continua existindo no preloader para superfícies somente-leitura (asserções vizinhas mantidas). Asserção corrigida com comentário — era o último vermelho do teste editado pela frente.

## Provas
- **Vermelho-antes (base limpa `32bb92e`, via stash):** 5 falhas nas 3 specs (as 4 fronteiras acima + 1 pré-existente abaixo).
- **Verde-depois:** 13/14 nas 3 specs alvo; regressão vizinha `root-entry-bootstrap-performance` + `root-entry-official-boundary-priority`: 16/16.
- **Apply-check:** patch aplica limpo da raiz sobre worktree fresca de `32bb92e`; 4/4 arquivos byte a byte idênticos; specs do head/boundary verdes (7/7) na árvore aplicada. Worktree descartável removida.

## Ressalva honesta (pré-existente, fora deste patch)
- `territory-entry-map-progressive-performance > "never hides the passive map canvas while territory data arrives"` falha **igual na base limpa** (asserção de `className` de skeleton contra `TerritoryEntryMapRuntime`, drift de produto alheio a esta área). Não tocado; candidato para a lane de mapa/território.

## Entrega
- Patch: `seo-perf-onda-pc-preconnect-loader.patch` (10.214 B, 4 arquivos) — pronto para entrar no cumulativo da lane de integração (após os 7 da GIT-34; sem conflito esperado: nenhum dos 7 toca estes arquivos).
- Integração/commit/push: **não feitos** — SSOT: só local até liberação do dono.
- VM limpa: vitest só nos arquivos alvo com timeout 280s, TMPDIR no worktree, sem tsc de projeto, sem build, sem Vite/preview, sem varredura na raiz. Nenhum job de PC aberto.

--agent seo-perf --onda onda-pc
