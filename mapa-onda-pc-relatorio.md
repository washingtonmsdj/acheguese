# Mapa — relatório (onda-pc, 13/12/2026 ~07:05 -03)

Agente: mapa (reposição da frente SEO/Performance, que fechou às 06:55). SSOT lida antes de começar; relatório da SEO lido. Candidato herdado: o teste "never hides the passive map canvas while territory data arrives" falhava igual na base limpa `32bb92e` — drift de `className` em `TerritoryEntryMapRuntime`.

## Causa raiz provada: spec desatualizada, produto correto
- A asserção positiva pinava `className="pointer-events-none h-full min-h-[12rem] w-full` no runtime. Essa string **não existe em nenhum arquivo de produto** na base — só nas specs (grep escopado em `src`/`tests`: 0 ocorrências em produto, 2 em testes).
- O canvas real é o `MapLibreAdapter` de `TerritoryEntryMapRuntime.tsx:291`, com `className="h-full min-h-[12rem] w-full md:min-h-[18rem] lg:min-h-[24rem]"`, prop `interactive` e controles de navegação (`navigationControlPosition="bottom-right"`). O wrapper promove a entrada ao runtime completo (`preloadFullMapLibreAdapterRuntime` — confirmado também pela frente SEO).
- Impor o pin ao produto seria defeito real: `pointer-events-none` no canvas desligaria arrastar/zoom/controles do mapa de entrada. O pin é resíduo da era passiva do mapa (o próprio título do teste dizia "passive map canvas").
- A invariante que o teste protege segue válida e preservada: sem `setMapReady(false)`, sem toggle `mapReady ? "opacity-100" : "opacity-0"`, sem `duration-500` no canvas (asserções negativas mantidas intactas).

## Correção (só nas specs, lugar certo)
- `territory-entry-map-progressive-performance.test.ts`: título "passive map canvas" → "entry map canvas"; pin positivo atualizado para o `className` vigente do canvas interativo + guarda negativa nova (`not.toContain('className="pointer-events-none h-full min-h-[12rem]')`) + comentário com o motivo.
- `territory-entry-map-arrival.test.ts`: a **mesma asserção duplicada** ("never hides the canvas while MapLibre is progressively rendering", linha 69) recebeu o mesmo pin corrigido e a mesma guarda — sem isso a spec vizinha seguiria vermelha pelo mesmo drift.

## Provas
- **Vermelho-antes (base limpa `32bb92e`, worktree própria):** 5 falhas em 14 testes nos 2 arquivos (2 do canvas + 3 das fronteiras da SEO ainda não integradas).
- **Verde-depois (só meu patch):** os 2 testes do canvas passam; restam 3 falhas, todas das fronteiras do patch SEO ainda não integrado.
- **Prova combinada (base + patch SEO + meu patch, worktree descartável):** arquivo progressive **inteiro verde**; chegada (arrival) com meu teste do canvas verde — 12/14 no total.
- **Apply-check:** meu patch aplica limpo sozinho sobre `32bb92e` e também depois do patch SEO (ordem de integração: após o `seo-perf-onda-pc-preconnect-loader.patch`); arquivo arrival byte a byte idêntico na árvore aplicada. Worktrees descartáveis removidas.

## Ressalva honesta / próximo candidato (fora deste patch)
- Na spec `territory-entry-map-arrival.test.ts` restam 2 vermelhos pré-existentes da **fronteira da SEO**, que o patch dela não cobriu (ela mexeu em outras 3 specs): (1) "requests map runtime and engine…" ainda espera `preloadPassiveMapLibreAdapterRuntime` no wrapper (o vigente é o Full); (2) "discovers style before render…" ainda espera preload de estilo no `main.tsx` (`DEFAULT_TILE_STYLE`/`mapStylePreload`), que não existe na base — o aquecimento vigente é o preconnect no loader. Mesmo padrão de drift, mas é desenho da lane SEO: candidato para a próxima frente SEO/integração repinar essas duas asserções na spec arrival.
- Clone raso (169 commits): o `-S` de histórico não alcança a era passiva; a prova da causa raiz é estrutural (produto atual + string inexistente em produto), não arqueológica.

## Entrega
- Patch: `mapa-onda-pc-canvas-classname.patch` (2.742 B, 2 arquivos de spec; nenhum arquivo de produto tocado).
- Integração/commit/push: **não feitos** — SSOT: só local até liberação do dono.
- VM limpa: vitest só nos arquivos alvo com timeout 280s, esperando vaga (máx. 3 simultâneos), TMPDIR no worktree, sem tsc de projeto, sem build, sem Vite/preview, sem varredura na raiz. Nenhum job de PC aberto.

--agent mapa --onda onda-pc
