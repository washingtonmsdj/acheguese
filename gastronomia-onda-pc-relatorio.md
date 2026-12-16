# Gastronomia — relatório (onda-pc, 13/12/2026 ~06:52 -03, reposição do despertador)

Agente: gastronomia (frente de área). SSOT lida antes de começar; relatório GIT-34 lido. Tarefa: fechar o trabalho NÃO entregue registrado pela GIT-34 na worktree `gastro-onda-pc-wt` (cart/checkout/currency, sem patch/relatório).

## O que havia na worktree interrompida
6 arquivos sobre a base `32bb92e` (branch `gastro-onda-pc`): 3 de código (`utils/currency.ts`, `cart/GastronomyCartService.ts`, `checkout/checkoutRules.ts`), 2 specs alteradas (`GastronomyCartService.spec.ts`, `checkoutRules.spec.ts`) e 1 spec nova (`utils/currency.spec.ts`). Trabalho coerente e completo — faltava só validar, gerar patch e relatar. Nenhuma alteração adicional de código foi necessária.

## Defeito provado (vermelho-antes)
Valores monetários corrompidos vindos de perfil/banco envenenavam sacola e checkout:
- `money(NaN)` lançava exceção (`NaN.toFixed` → NaN propagado) e `money(Infinity)` idem; taxa de entrega negativa era aceita, gerando total menor que o subtotal.
- Prova: na árvore de apply-check, revertendo só os 3 arquivos de código para a base e mantendo as specs novas → **5 testes falham, 12 passam** (os 12 incluem o guarda de regressão do desconto legítimo).

## Correção na raiz (no primitivo monetário, não nos consumidores)
- `currency.ts`: `money()` passa a neutralizar entrada não finita/não numérica para 0 (contrato documentado no código); sinal preservado — `price_adjustment` negativo continua sendo desconto legítimo de variação. Novo `nonNegativeMoney()`: além do contrato de `money`, nunca é negativo — para valores de cobrança.
- Consumidores trocam `money` → `nonNegativeMoney` só onde é cobrança: taxa de entrega em `GastronomyCartService.resolveDeliveryFee`/`recalculateCartTotals` e em `checkoutRules.resolveDeliveryFeeForFulfillment`; subtotais de itens em `recalculateCartTotals` e `applyFulfillmentToCart` (item corrompido NaN/negativo/Infinity conta 0, não derruba a soma).

## Provas
- Verde na worktree da lane: 3 arquivos alvo, **17/17 testes** (CartService 7, checkoutRules 6, currency 4), timeout 280s, TMPDIR local.
- Apply-check obrigatório (SSOT): patch aplicado da raiz sobre worktree fresca de `32bb92e` → aplica limpo, **6 arquivos byte a byte idênticos** à worktree da lane, specs **17/17 verdes na árvore aplicada**.
- Vermelho-antes: 5 falham sem a correção (acima).

## Entrega
- Patch: `gastronomia-onda-pc-cart-checkout-currency.patch` (6 arquivos, 144+/7−) em `~/workspace/acheguese-remoto/`.
- Sem commit/push (SSOT: integração só local até liberação do dono). Zero uso do PC. Nenhum Vite/preview aberto; worktree descartável de apply-check removida; `/tmp` da VM estava 89% cheio no início (60 MB livres) — apply-check foi feito em worktree no workspace, não em /tmp.

## Ressalvas / próximos candidatos
- A worktree `gastro-onda-pc-wt` segue com as mudanças staged (origem do patch) — a lane de integração pode descartá-la após consumir o patch.
- Candidatos seguintes da área (não feitos nesta rodada): outros consumidores de `money()` fora de gastronomia que tratem cobrança; auditoria de `delivery_fee` persistido em perfis existentes (dado real, exige fonte — nada inventado).

--agent gastronomia --onda onda-pc
