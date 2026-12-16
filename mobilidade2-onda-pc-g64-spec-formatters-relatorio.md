# Lane MOBILIDADE-2 — onda-pc (relatório)

**Fechada — os 2 candidatos entregues. (1) G64 vermelho na base era SPEC DESATUALIZADA, não defeito de produto: corrigida a spec, produto intacto. (2) Formatador gêmeo de Rotas tinha a mesma classe de defeito ("1h 60min") com evidência própria: corrigido na raiz + spec nova. Sem commit/push (SSOT: integração só local). Nenhum job de PC aberto.**

## Candidato nº 1 — `MobilityLifecycleSingleAuthorityG64.test.ts` (2/5 na base)

**Causa raiz (provada):** a spec foi escrita quando `getDriverRideActionAvailability` (`src/core/mobility/core/DriverRideActionPolicy.ts`) devolvia 3 campos. A policy foi legitimamente expandida para 5 — `canStartPickupRoute` e `canConfirmBoarding`, derivados da `RideStateMachine` — e os campos novos são consumidos de verdade por `CanonicalDriverRidesList.tsx` (linhas 72/75) e `DriverPassengerRideProgression.tsx`. A spec nunca foi atualizada e usa `toEqual` (igualdade exata de objeto).

**Vermelho-antes reproduzido** (worktree limpa de `32bb92e`, `--pool=forks`): 2 failed / 3 passed; os diffs mostram **só** os 2 campos novos como linhas `+` no recebido — **nenhum valor esperado divergiu** (ex.: `driver_on_the_way` recebido traz `canConfirmBoarding: true`, coerente com `driver_arriving → passenger_boarded` na state machine). Remover os campos do produto quebraria os 2 consumidores — o lugar certo da correção é a spec.

**Correção (só a spec, 1 arquivo):** todas as asserções `toEqual` passam a travar o contrato completo de 5 campos, com valores derivados da `RideStateMachine` (ex.: `driver_accepted` → `canStartPickupRoute: true`; `driver_arriving`/`driver_on_the_way` → `canConfirmBoarding: true`; `driver_arrived`/`cancelled` → tudo `false`, fail-closed preservado).

**Verde-depois:** G64 **5/5**; regressão vizinha na mesma rodada: `DriverRideCardActionPolicyG126` 3/3 + `MobilityPassengerBoardingSecurity` 3/3 (11/11 no total).

## Candidato nº 2 — `formatDuration` de Rotas (evidência própria)

`src/core/routing/services/formatters.ts` `formatDuration(seconds)` tinha a mesma classe de defeito da frente anterior: arredondava o resto separado da hora e não tinha portão de validade. Provado por spec nova colocada ao lado (`formatters.spec.ts`, padrão do diretório): **vermelho-antes 2 failed / 1 passed** — `7199s → "1h 60min"`, `3599s → "60 min"`, `-30 → "-30s"`, `NaN → "NaNs"`, `Infinity → "Infinityh"`.

**Correção (raiz, espelhando a doutrina da correção de mobilidade):** entrada não-finita/negativa → `"—"`; arredonda os **segundos totais** uma vez e, acima de 60s, os **minutos totais** uma vez antes de dividir — resto sempre 0–59. Exatos preservados: `0→"0s"`, `30→"30s"`, `60→"1 min"`, `2700→"45 min"`, `3600→"1h"`, `5400→"1h 30min"`, `7200→"2h"`.

**Verde-depois:** spec nova **3/3**; regressão vizinha `CommunityInterestRegistrationService.test` **6/6** + G64 **5/5** na mesma rodada (14/14).

## Apply-check e regras

- **Apply-check OK:** patch aplicado da raiz em worktree fresca de `32bb92e`; os 3 arquivos **byte a byte idênticos**; specs **8/8** na árvore aplicada.
- VM limpa: vitest só nos arquivos alvo, timeout 280s, `--pool=forks`, TMPDIR no workspace (`/tmp` a 89%), sem tsc de projeto, sem build, sem preview; `npm ci` só no worktree da lane (não havia `node_modules` em nenhuma árvore); worktrees removidos ao fechar; main intacta em `32bb92e`.

## Entregas

- Patch: `mobilidade2-onda-pc-g64-spec-formatters.patch` (5.100 B, 3 arquivos — delta sobre a main `32bb92e`: spec G64 corrigida, `formatters.ts` de Rotas, spec nova de formatters)
- Relatório: este arquivo.

## Próximos candidatos / ressalvas

1. `formatDistance` no mesmo `formatters.ts` também não tem portão de validade (`-5 → "-5 m"`, `NaN → "NaN m"`) — mesma doutrina fail-closed, mas é distância, não duração: fora do escopo desta frente; registrar pra lane de Rotas decidir.
2. Forma de pagamento restrita a `PAYMENT_METHOD` e horário de saída no passado — decisões de produto do dono (ondas 47/49), sem toque.
3. Módulo `mobility` segue `paused`; nada de dado inventado.

--agent mobilidade-2 --onda onda-pc
