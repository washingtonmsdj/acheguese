# Lane ADMIN/DADOS onda-pc (reposicao) — getStats de Cupons e Promocoes sem teto silencioso

**Fechada — defeito real corrigido na raiz, spec nova 6/6, regressao das ondas de dinheiro 22/24 verde (15/15), apply-check confirmado em worktree fresca (aplica limpo, md5 identico, spec 6/6 na arvore aplicada), sem commit/push (SSOT: integracao so local). Patch NAO sobrepoe o cumulativo da GIT-34 (arquivos fora dos 56 dele) — pode entrar como 8o patch da fila.**

## Defeito provado

Mesma familia fechada nas ondas 9–21 e na lane admin anterior (notificacoes/mobilidade/analytics), mas estes dois servicos — citados pela lane anterior como "ainda nao auditados nesta otica" — ficaram de fora:

1. **`AdminCouponsService.getStats()`** — UMA consulta `.select("is_active, usos, validade")` sem `.range()` e sem ordem: total, ativos, expirados, `totalUsage` e `invalidRows` derivados de ate 1.000 cupons arbitrarios (teto padrao do PostgREST).
2. **`AdminPromotionsService.getStats()`** (consumidor vivo: tela AdminPromocoes) — UMA consulta `.select("*")` sem `.range()` e sem ordem: total, ativos, expirados, agendados, `byType`, `totalDiscountValue`, `totalUsage` e `invalidMoneyRows` derivados de ate 1.000 promocoes arbitrarias.

Acima de 1.000 linhas, o painel admin mostrava numeros de um subconjunto arbitrario como se fossem o todo — sem erro, sem aviso.

## Correcao (2 arquivos de producao, sem migration)

Os dois `getStats()` paginam com `.range()` em paginas de 1.000 ate esgotar o conjunto, com ordem estavel por `id` — mesmo desenho das ondas 9–21 e da lane admin anterior. Erro em qualquer pagina propaga (os dois ja lancavam no erro da consulta unica; nenhum numero parcial disfarcado de completo). Nenhuma assinatura ou consumidor muda; as projecoes e as regras fail-closed de dinheiro das ondas 22/24 (sanitizacao de contagem/desconto/validade) foram mantidas intactas.

## Provas

- **Vermelho-antes:** spec nova contra os servicos pre-onda = **4 failed / 2 passed** (totais travados em 1.000 de 1.100/1.050; os 2 verdes sao os conjuntos vazios, verdade por construcao). Fake PostgREST com semantica real: teto de 1.000 sem range, range fatia, ordens encadeadas, erro injetavel por pagina.
- **Verde-depois:** spec nova `AdminCouponsPromotionsStatsExhaustiveOndaPc.spec.ts` **6/6** (exaustao de cupons, exaustao de promocoes, erro na 2a pagina propaga nos dois, vazios zerados).
- **Regressao:** `AdminCouponsMoneyFailClosedOnda24` 9/9 + `AdminPromotionsMoneyFailClosedOnda22` 6/6 = **15/15** na mesma rodada (21/21 com a spec nova).
- **Ressalva honesta:** `affectedRowOnda9.spec.ts` roda **2 failed / 2 passed** — confirmado IDENTICO na base limpa `32bb92e` sem o meu patch (mutacoes de promocoes/alertas, fora do escopo `getStats`): falha pre-existente, nao regressao desta onda. Vale a integracao investigar junto das specs `Exhaustive`.
- esbuild OK nos 2 arquivos de producao + spec; `git diff --check` limpo.
- **Apply-check OK:** worktree fresca de `32bb92e`, `git apply` da raiz — aplica limpo, 3 arquivos byte a byte identicos (md5 conferido um a um), spec **6/6** na arvore aplicada.
- Ambiente limpo ao fechar: symlinks de `node_modules` desfeitos, worktrees e branch da lane removidos, scratch removido, nenhum Vite/preview aberto por esta lane.

## Entregas

- Patch (3 arquivos — 2 producao + 1 spec nova, 10.636 B): [admin-onda-pc-cupons-promocoes-stats.patch](sandbox://workspace/acheguese-remoto/admin-onda-pc-cupons-promocoes-stats.patch) — aplicar sobre a main `32bb92e`, independente do cumulativo GIT-34
- Relatorio: [admin-onda-pc-cupons-promocoes-stats-relatorio.md](sandbox://workspace/acheguese-remoto/admin-onda-pc-cupons-promocoes-stats-relatorio.md)
- Spec: `src/core/admin/services/__tests__/AdminCouponsPromotionsStatsExhaustiveOndaPc.spec.ts` (6 testes)

## Proximos candidatos (registrados, sem toque)

- `AdminCouponsService.getActiveCoupons()` — lista unica sem range (sem consumidor vivo no admin hoje; o `getActiveCoupons` da CuponsPage e outro, de `business.admin.ts`, que tambem merece a mesma auditoria).
- `AdminPromotionsService.getExpiringPromotions()` — lista filtrada por janela sem range; `getTopPromotions(limit)` tem `.limit()` intencional, mas sem desempate estavel.
- `AdminSuspendedDriverMetricsService.load()` — `.in(...)` unico pela lista do chamador (se a lista passar de 1.000 suspensos, a intersecao com `driver_data` trunca em silencio).
- `AdminProfileGovernance*` segue sem auditoria nesta otica (superficie propria, arquivos grandes).

`--agent admin-dados --onda onda-pc`
