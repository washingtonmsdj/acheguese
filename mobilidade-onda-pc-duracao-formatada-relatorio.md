# Lane MOBILIDADE — onda-pc 2 (relatório)

**Fechada — `formatDuration` de mobilidade produzia "1h 60min" e vazava "-5 min"/"NaNh"/"Infinityh"; corrigido na raiz (arredonda o total antes de dividir + fail-closed "—"). Sem commit/push (SSOT: integração só local). Nenhum job de PC aberto. Fora do cumulativo GIT-34 (que toca `MobilityAvailabilityAuthority.test.ts`, `NeighborRankingPanel`, `MobilityChatList` e `RideTracker` — nenhum arquivo em comum).**

## Defeito (causa raiz, provado)

`formatDuration(minutes)` em `src/core/mobility/services/mobility.helpers.ts` (reexportado como `MobilityService.formatDuration`) arredondava **o resto separado da hora**: `hours = floor(m/60)`, `remaining = round(m % 60)`. Quando o resto arredonda pra 60, a hora não é promovida — texto impossível exibido como duração/ETA de corrida:

- `119,6` → `"1h 60min"` · `119,9` → `"1h 60min"` · `179,8` → `"2h 60min"` · `59,6` → `"60 min"` sem promover
- Sem nenhum portão de validade: `-5` → `"-5 min"`, `NaN` → `"NaNh"`, `Infinity` → `"Infinityh"` — na contramão da doutrina fail-closed da área (`coordinatePair`, `fareMoney`, `ridePrice`: valor sem prova não vira dado exibido).

## Correção (raiz, 1 arquivo de produção + 1 spec nova)

`mobility.helpers.ts`: (1) entrada não-finita ou negativa devolve `"—"` (placeholder fail-closed já usado na UI de mobilidade, ex. `RideHistoryList`/`RideHistoryUnified` para fare ausente); (2) arredonda o **total** de minutos uma única vez e só então divide em horas/resto — o resto fica sempre em 0–59. Valores exatos preservados byte a byte: `0→"0 min"`, `45→"45 min"`, `60→"1h"`, `90→"1h 30min"`, `120→"2h"`.

Spec nova: `src/core/mobility/services/__tests__/mobilityHelpersDuration.spec.ts` (3 testes: formato vigente, promoção de hora no arredondamento, fail-closed).

## Provas

- **Vermelho-antes:** spec na base limpa `32bb92e` = **2 failed / 1 passed** (falhas exatamente no "60min" e no fail-closed).
- **Verde-depois:** spec **3/3**; regressão vizinha na mesma rodada (`--pool=forks`, só arquivos alvo): `fareMoney.spec` **5/5**.
- **Apply-check OK:** patch aplicado da raiz em worktree fresca de `32bb92e`, os 2 arquivos **byte a byte idênticos** e spec **3/3** na árvore aplicada.
- Regras de VM limpa: vitest só nos arquivos alvo com timeout 280s, `--pool=forks`, TMPDIR no workspace (o `/tmp` está a 89%), sem tsc de projeto, sem build, sem preview; worktrees e symlinks removidos ao fechar; main intacta em `32bb92e`.

## Ressalva honesta (pré-existente, NÃO é regressão desta frente)

`MobilityLifecycleSingleAuthorityG64.test.ts` falha **2/5 na base limpa** (confirmado com a árvore sem o meu patch: "derives driver actions from the canonical state machine" e "canonicalizes deterministic aliases…"). Não toquei — é da superfície de lifecycle/autoridade, fora deste alvo.

## Entregas

- Patch: `mobilidade-onda-pc-duracao-formatada.patch` (2.723 B, 2 arquivos — delta sobre a main `32bb92e`)
- Relatório: este arquivo.

## Próximos candidatos

1. **G64 vermelho na base** (acima) — investigar a divergência lifecycle × state machine na causa raiz.
2. O formatador gêmeo de rotas tem a mesma classe de defeito: `src/core/routing/services/formatters.ts` `formatDuration(seconds)` — `7199s` → `"1h 60min"` (área Rotas, não Mobilidade; registrar pra lane dela).
3. Forma de pagamento restrita a `PAYMENT_METHOD` e horário de saída no passado — decisões de produto do dono (ondas 47/49), sem toque.
4. Módulo `mobility` segue `paused`; nada de dado inventado.

--agent mobilidade --onda onda-pc-2
