# Mobilidade — Admin/Analytics — Relatório 2 (lane ADMIN/ANALYTICS, retentativa, onda despertador 16/12/2026 02:18)

**Status: CONCLUÍDO — 1 defeito provado e corrigido na raiz (spec defasada); patch entregue, sem commit/push, zero PC.**

## Método (sem repetir o ENOSPC da tentativa 1)
- Worktree própria DENTRO de `~/workspace` (`wt-mob-admin-analytics2`) sobre a main atual `aa61167`; nada em `/tmp`.
- `node_modules` por SYMLINK de `~/workspace/acheguese-a11y-wt-pc/node_modules` (integridade conferida: `vitest 4.1.12` roda; sem diff de `package.json`/lock entre `32bb92e` e `aa61167`). PROIBIDO install — nenhum `bun/npm install` executado. `TMPDIR` local no worktree. Rodadas `--pool=forks`, timeout 280s, respeitando o teto de 3 vitest.

## Vermelho-antes (árvore limpa, `aa61167`)
Rodada única das 5 specs alvo: **1 failed | 4 passed (14 testes: 1 failed | 13 passed)**.
- Falha: `AdminMobilityAnalyticsAuthorityG103` — "uses realized completed value and never suggested price as revenue" esperava o literal `ride.final_price ?? ride.actual_fare ?? 0` no hook `useAdminMobilityAnalytics`.
- Verdes de primeira: G109, G98, G99, G97.

## Causa raiz
Não é defeito de produto — é spec defasada em conflito direto com spec mais nova:
- O hook já resolve o valor pelo SSOT fail-closed `fareMoney`: `resolveFareAmount(ride.final_price, ride.actual_fare)` = `parseFareMoney(final) ?? parseFareMoney(actual) ?? 0` (rejeita negativo/NaN/>2 casas; `final_price` corrompido não apaga `actual_fare` válido) e soma com `sumFareAmounts(completedRides)`. É estritamente mais forte que o `??` cru esperado pelo G103.
- A spec `AdminAnalyticsFareFailClosed` (onda 12 de pagamentos) exige exatamente essa forma e **proíbe** `ride.final_price ?? ride.actual_fare` no mesmo hook. Reverter o produto pro literal do G103 quebraria essa spec e reabriria o furo fail-closed.

## Correção (patch mínimo, só a spec G103)
- `AdminMobilityAnalyticsAuthorityG103.test.ts`: expectativa trocada para `resolveFareAmount(ride.final_price, ride.actual_fare)` + guarda nova `not.toContain("ride.final_price ?? ride.actual_fare")`. Intenção original preservada (valor realizado, nunca `suggested_price` — as demais asserções intactas).

## Provas
- Pós-patch, rodada alvo + regressão: **6 arquivos, 18/18 testes verdes** (G103, G109, G98, G99, G97 + `AdminAnalyticsFareFailClosed`).
- Apply-check: patch aplica limpo em worktree nova sobre `aa61167`, arquivo byte a byte idêntico, G103 verde na árvore aplicada (4/4).
- Patch: `~/workspace/acheguese-remoto/mobilidade-admin-analytics-2.patch` (1 arquivo, +2/−1).

## Limpeza e ressalvas
- Worktrees `wt-mob-admin-analytics2` e `wt-mob-admin-applycheck` removidas, symlinks removidos, nenhum processo Vite/preview aberto. `/tmp` livre ao fechar: 491 MB.
- Nenhum defeito de produto encontrado nesta lane; G109/G98/G99/G97 verdes sem alteração.

--agent mobilidade-admin --onda onda-despertador-0218
