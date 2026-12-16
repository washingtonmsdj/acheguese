# Mobilidade — Disponibilidade/Presença 2 (onda despertador 02:18, 16/12/2026)

Lane: motorista disponibilidade/presença. Base: main `aa61167`, worktree própria, `--pool=forks`, sem commit/push, zero PC. Alvo já entregue `MobilityAvailabilityAuthority.test.ts` NÃO repetido.

## Varredura (árvore limpa, antes do patch)
5 specs alvo: **4 verdes, 1 vermelha** (22 testes: 21 ✓, 1 ✗).
- ✓ DriverAvailabilityCanonicalCoverageG92, DriverAvailabilityOwnershipG151, MobilityDriverLocationAuthority, MobilityDriverPresenceSSOTG83.
- ✗ **DriverActivityReadOwnershipG145**: exigia `DRIVER_ACTIVITY_SESSION_LIMIT = 300` em `DriverActivityStatsService.ts`.

## Defeito provado (vermelho-antes)
Spec desatualizada pela refatoração da onda 23 (commit `1903bde`): o serviço trocou o LIMIT único de 300 por **paginação** `DRIVER_ACTIVITY_SESSION_PAGE_SIZE = 300` + `.range(...)` (o LIMIT silencioso subnotificava motoristas com >300 corridas — comentário no próprio serviço) e a agregação foi extraída para `driverActivityAggregates.ts`. O código de produção está correto e intencional; `statusFailClosed.spec.ts` já trava o contrato novo e está verde. Regressão vizinha do mesmo serviço, `directReadProjections.spec.ts`, estava vermelha pela **mesma causa** (2 testes: `minutesBetween(...)` inline e `DRIVER_ACTIVITY_SESSION_LIMIT`).

## Correção na raiz (patch, só specs — nenhum código de produção)
- `DriverActivityReadOwnershipG145.test.ts`: trava o contrato vigente — PAGE_SIZE=300, `.range(from, from + PAGE_SIZE - 1)`, ausência de `DRIVER_ACTIVITY_SESSION_LIMIT`, projeção estreita mantida.
- `directReadProjections.spec.ts` (extensão mínima, mesma causa/serviço): duração verificada onde vive hoje (`aggregateCompletedRideSessions(rides)` + `parseValidDate(ride.started_at/completed_at)` em `driverActivityAggregates.ts`); recorte no servidor exige PAGE_SIZE e proíbe o LIMIT antigo.

## Provas
- Verde pós-patch: 7 arquivos (5 alvo + directReadProjections + statusFailClosed) = **86/86 testes ✓**.
- Apply-check: patch aplica limpo na base `aa61167` (worktree de verificação), arquivos byte a byte idênticos, specs verdes na árvore aplicada (11/11 nos 2 arquivos alterados).
- Patch: `mobilidade-disponibilidade2-onda-despertador-0218.patch` (2 arquivos, +18/−6).

## Ressalvas
- `node_modules` via symlink de worktree vizinha (package.json/lock idênticos entre `32bb92e` e `aa61167` — diff vazio). Worktrees removidas ao fechar; nenhum processo Vite/preview aberto.
- Módulo mobility segue `paused`; nada inventado, nenhuma ativação.

--agent mobilidade-disponibilidade --onda onda-despertador-0218
