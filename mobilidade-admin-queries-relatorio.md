# Mobilidade — Admin Queries / Deriva de Camada (auditoria)

- Lane: admin queries · Onda: onda-despertador-0218 (16/12/2026) · Base: main `aa61167` (clone `acheguese-remoto`)
- Método: worktree própria em `~/workspace` sobre árvore limpa, `node_modules` por symlink de worktree íntegro (`acheguese-mob-admin-wt`; `mob2-wt` inexistente/incompleto, não usado), TMPDIR local no worktree, `--pool=forks`, timeout 280s, só o arquivo alvo. Sem commit/push, zero PC. Módulo mobility segue `paused`.

## Varredura (grep escopado em `src/modules/mobility`)

Specs que leem `src/core/admin/services/admin.queries.ts`: **exatamente 5**.

| Spec | Situação |
|---|---|
| `AdminRealtimeMobilityAuthorityG100.test.ts` | Já corrigida nesta onda (lane realtime) — fora do escopo, não repetida |
| `AdminRealtimeResponseTimeG108.test.ts` | Idem — não repetida |
| `AdminRealtimeRideProjectionG110.test.ts` | Não lê `admin.queries.ts` (lê os readers delegados); já tratada — não repetida |
| `AdminRealtimeRideSeparationG111.test.ts` | Já corrigida nesta onda — não repetida |
| `AdminRealtimeDriverSeparationG112.test.ts` | Já corrigida nesta onda — não repetida |
| `AdminAnalyticsFareFailClosed.test.ts` | **Única restante** — auditada nesta lane |

Nenhuma outra spec de mobilidade (111 arquivos em `__tests__/`) lê `admin.queries.ts`, direta ou indiretamente.

## Auditoria da spec restante

`AdminAnalyticsFareFailClosed` cobra 4 literais, 1 deles em `admin.queries.ts`:

- `resolveFareAmount(ride.final_price, ride.actual_fare)` — **presente** em `admin.queries.ts:278` (não migrou para serviço delegado; a soma de receita segue na própria camada de queries).
- `parseFareMoney(raw.final_price)` — **presente** em `admin.queries.ts:120`.
- Banimentos `getNumeric(ride.final_price` / `getNumeric(raw.final_price` — **respeitados**: `getNumeric` só é usado para `rating`/`total_rides` (linhas 89–90, 293), nunca para fare.

Os outros 3 testes da spec miram arquivos que também **não** delegaram os literais cobrados: `useAdminMobilityAnalytics.ts` (`resolveFareAmount`/`sumFareAmounts`), `AdminMobilityService.ts:142` (`completed_value: sumFareAmounts(completedRides)`) e `MobilityAdminQueryService.ts:258,263-264` (`.select("status, final_price, actual_fare")` + `parseFareMoney(...)` nos dois campos). Ou seja: ao contrário do caso realtime (autoridade em `AdminMobilityRealtimeRideReadService`), aqui **não há deriva de camada** — os literais vivem exatamente onde a spec os cobra.

## Prova

- Rodada alvo em árvore limpa (`aa61167`), worktree própria, `--pool=forks`: **1 arquivo, 4/4 testes verdes** (1,73s).
- Sem vermelho-antes: nada a provar como defeito — nem de spec, nem de produto.

## Entrega

- **Sem patch** — auditoria verde, conforme o brief (tudo verde = relatório sem patch).
- Worktree e symlink removidos ao fechar; nenhum processo Vite/preview aberto; nenhum `vitest` deixado rodando por esta lane.
- Ressalva: a auditoria cobriu apenas leitura direta de `admin.queries.ts` dentro de `src/modules/mobility`, como briefado; specs que leem a fachada (`AdminMobilityService`/`MobilityAdminQueryService`) são objeto de outras lanes desta onda.

--agent mobilidade-admin-queries --onda onda-despertador-0218
