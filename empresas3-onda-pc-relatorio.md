# Empresas-3 — onda-pc (reposição da Empresas-2, 13/12/2026) — relatório curto

**Entrega:** `empresas3-onda-pc-getclosingtime.patch` (incremental, 280 linhas, 2 arquivos) — aplica **depois** de `empresas2-onda-pc-businesshours-ssot.patch` sobre a base `32bb92e`, branch `empresas3-onda-pc`, worktree `~/workspace/acheguese-empresas3-wt`. Sem commit/push, conforme SSOT. Candidato registrado no relatório da Empresas-2.

## Defeito provado (vermelho-antes)

`getClosingTime(schedule)` em `src/shared/utils/businessHours.ts` devolvia o fechamento da **primeira** faixa encontrada no texto (`matches[0]`), sem olhar o dia atual — no sábado anunciava o fechamento da sexta. Defeitos colaterais da mesma implementação: o guarda `includes("fechado") && includes(diaAtual)` no texto inteiro anulava o fechamento de hoje quando **outro** dia estava fechado mas nomeava o dia atual em sua linha; e um fechamento já passado era devolvido como se fosse o de hoje.

Spec: +9 testes no describe `getClosingTime` em `src/shared/utils/businessHours.spec.ts`. Contra a implementação anterior (base + patch da Empresas-2): **7 falhas / 12 passes** — sábado herdando fechamento da sexta, virada com linhas fora de ordem, domingo sem expediente, sábado fora de "segunda a sexta", 2ª faixa do dia ignorada, fechamento já encerrado, e "fechado" de outro dia anulando hoje. Os passes eram as regressões esperadas.

## Correção na raiz

- `getClosingTime` reescrito sobre o parsing já existente do módulo: novo `parseTextSegments` compartilhado (extraído de `isOpenFromTextSegments`, que passou a consumi-lo sem mudar de comportamento) resolve dias (único, intervalo, sem dia = todos) e faixas por trecho, descartando trechos "fechado" por trecho — some o guarda global por substring.
- Semântica convergente com a SSOT (`getOpeningStatus`/`getTodaySchedule`/`getActiveSchedule` de `core/business/utils/openingHoursHelpers`): (1) virada overnight do dia anterior ainda vigente → fechamento é o dessa faixa; (2) senão, primeira faixa **de hoje** ainda não encerrada (vigente ou próxima do dia, em ordem de abertura) — com múltiplas faixas, nunca devolve fechamento de faixa já encerrada; (3) dia sem expediente, fechado hoje, "24 horas" ou expediente de hoje já encerrado → `null`.
- Formato de retorno passa a ser o da SSOT (`HH:MM` com zero à esquerda, via `extractTimeRanges`); consumidores no repo: nenhum além da definição/barrel (verificado por grep escopado em `src`).

## Provas

- Vermelho-antes: 7 failed / 12 passed (spec completa na implementação anterior).
- Verde-depois: spec alvo **19/19** + `openingHoursHelpers.test.ts` **3/3** (SSOT) — vitest só nos arquivos alvo, com timeout, `--pool=forks`, TMPDIR local do worktree.
- Sintaxe do arquivo editado via esbuild isolado: OK (sem `tsc` de projeto, sem build, sem Vite).
- **Apply-check:** worktree fresco da base `32bb92e`, aplicados em sequência o patch da Empresas-2 e o desta frente a partir da raiz; os 2 arquivos byte a byte idênticos aos da lane; spec verde na árvore aplicada (22/22). Worktree de apply-check removido.

## Candidato RPC `openStatus` (não tocado, por desenho)

Segue como registrado pela Empresas-2 (snapshot público gravando `openStatus` fixo, incl. migration `20261113090500`): exige decisão cliente×RPC e migration renumerada — fica para a lane de integração. Nenhuma evidência nova coletada nesta onda (não re-auditei as migrations; nada a acrescentar ao registro anterior).

## Próximos candidatos

- Decidir e corrigir o `openStatus` do snapshot (acima, lane de integração).
- `parseBusinessHours` no mesmo arquivo marca `isToday` só por nome de dia isolado (intervalos tipo "segunda a sexta" nunca marcam hoje) — auditar numa próxima onda se vale convergir para o mesmo parsing de trechos.

## Ressalvas

- Base local `32bb92e`; integração/push seguem bloqueados pela SSOT — nada afirmado como integrado. O patch é incremental sobre o da Empresas-2: aplicar fora dessa ordem não foi testado.
- Sem uso do PC nesta frente (trabalho leve coube na VM; fila do agente não foi necessária).
- Nenhuma sujeira de VM: sem Vite/preview, sem `tsc` inteiro, sem varredura na raiz; `node_modules` foi symlink para o worktree da frente Empresas, removido antes de gerar o patch — o patch contém só os 2 arquivos da frente.
