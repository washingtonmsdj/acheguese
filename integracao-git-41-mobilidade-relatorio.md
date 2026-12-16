# Integração GIT-41 — pilha rebaseada para e6b30f6 (onda despertador, 16/12/2026)

Agente: integracao-git. SSOT arquivada e relatório da GIT-40 lidos antes de começar. **Integração só local, sem commit/push, zero PC.** Método: worktrees descartáveis próprias dentro de `~/workspace` (`git41-wt` em `e6b30f6` + `git41-aa` em `aa61167` só para extrair o delta original), TMPDIR local, `node_modules` por symlink de `acheguese-a11y-wt-pc`, nenhum install, apply sempre da raiz.

## Entregas

1. `integracao-git-41-cumulativo-rebase-e6b30f6.patch` — cumulativo GIT-34 rebaseado: **55 arquivos** (os 56 originais menos o spec de pricing, absorvido — abaixo).
2. `mobilidade-edge-inventario-e6b30f6.patch` — versão enxuta do inventário de edge: **só os 2 arquivos ainda necessários** (`edge-cors-preflight-onda35`, `edge-service-role-gates-onda33`), hunks verbatim do patch original.

## Resolução dos 3 conflitos do cumulativo (arquivo a arquivo)

| Arquivo | Veredito | Detalhe provado |
|---|---|---|
| `tests/architecture/mobility-pricing-facade-ssot.test.ts` | **ABSORVIDO pela main — fora do patch rebaseado** | A main `e6b30f6` já contém os 2 deltas do cumulativo e mais fortes: mesma troca de regex `[\s\S]*?` → `[^{}]*` e expectativa do broker como `supabaseAdmin.rpc("mobility_issue_price_quote"` **+** `not.toContain("mobility_price_quotes")` (o cumulativo pedia só `rpc("mobility_issue_price_quote"`). Manter o hunk seria regredir a asserção. Spec da main passa na pilha final (3/3). |
| `src/modules/business/gastronomy/components/FoodItemCard.tsx` | **ADAPTADO sobre a fonte atual** | A main evoluiu o arquivo (guarda `promotionPercent`/`hasPromotion` contra desconto inválido) sem absorver o delta do cumulativo (piso de fonte/contraste). Aplicadas as 5 trocas semânticas do cumulativo sobre o código novo, com contagem conferida (1 ocorrência cada): selo promocional `text-[9px]`→`text-[10px]` (mantido `-{promotionPercent}%` da main), aberto/fechado `bg-green-500/90`/`bg-red-500/90`→`bg-green-700`/`bg-red-700`, badges Vegano `bg-green-600/90`→`bg-green-700`, Vegetariano `bg-green-500/90`→`bg-green-700`, Picante `bg-orange-500/90`→`bg-orange-700`, todos `text-[9px]`→`text-[10px]`. |
| `src/modules/business/company/pages/TerritoryBusinessDetail.css` | **ADAPTADO sobre a fonte atual** | Delta do cumulativo = 8 pisos de fonte (min-font-floor), todos ancorados por seletor e ainda pendentes na main: `.bd-rating-bars>span` 9→10px, `.bd-map-context` 9→10px, `.bd-contact-actions a/button` 9→10px, `.bd-related-grid strong` 9→10px, `.bd-related-grid small` 8→10px, `.bd-related-grid span` 8→10px, `.bd-logo-card span` 9→10px (no breakpoint 820px), `.bd-mobile-status` 9→10px. A evolução da main no mesmo arquivo (seletores `.bd-related-item` no related-grid + bloco `forced-colors` ao final) foi **mantida intacta** — os blocos individuais strong/small/span que o cumulativo toca não foram alterados por ela. |
| Demais 53 arquivos do cumulativo | **MANTIDOS verbatim** | Aplicaram limpos sobre `e6b30f6` com `git apply --exclude` dos 3 acima; entram no patch rebaseado sem edição. |

Nenhum conflito ficou sem arbitragem segura — nada foi forçado.

## Edge enxuto

- Rate-limit e verify-jwt: **fora** da versão enxuta — confirmados absorvidos e superados pela main (na pilha final, os specs da própria main passam: rate-limit 7/7, verify-jwt **8/8** — a main tem 1 teste a mais que os 7 do patch antigo).
- Cors (8 testes) e service-role (8 testes): hunks verbatim, aplicam limpos sobre `e6b30f6`. Lembrando a SSOT: `edge-service-role-gates-onda33` casa com o `.gitignore` (`*service-role*`) — na integração definitiva entra com `git add -f`.

## Prova da pilha final completa sobre `e6b30f6`

Apply-check + apply em sequência, **16/16 limpos**: (1) cumulativo rebaseado GIT-41 → (2–15) duracao-formatada, g64-spec-formatters, disponibilidade2, entregas, onboarding-cadastro, seguranca-g84-aperto, admin-analytics-2, diretorio-motoristas, entregas-g69g82, aposentadorias, admin-realtime, painel-motorista, passageiro-link-publico, motoboy-g88 → (16) edge enxuto. Árvore final: 83 entradas de status (o spec service-role não conta — está no `.gitignore`).

Specs alvo, rodada única `--pool=forks`, timeout 280s, TMPDIR local — **9 arquivos, 52/52 verdes**:

- Mobilidade: `mobility-pricing-facade-ssot` 3/3 (versão da main), `DriverStatsSemanticsG88` 5/5, `SafetyRideShareLocationGate` 8/8.
- Regressão do cumulativo: `min-font-floor-contrast` 2/2 (prova "nenhum texto-fonte abaixo de 10px em `src/`" — valida as adaptações de CSS/Food), `forced-colors-contrast` 3/3 (bloco novo da main preservado).
- Segurança (os 4): cors 8/8, service-role 8/8, rate-limit 7/7, verify-jwt 8/8.

## Estado final e ressalvas

- Sem commit/push; worktrees `git41-wt`/`git41-aa`, symlink e TMPDIR removidos; sem Vite/preview, sem `tsc` de projeto, sem build, sem install, sem varredura na raiz.
- Ressalva: regressão ampla da pilha não foi repetida — só as specs alvo acima, como manda o brief/SSOT (bateria ampla é do CI).
- A pilha sobre `aa61167` (GIT-40, 16 patches) segue válida para a base antiga; para a base atual `e6b30f6`, a pilha a usar é esta: cumulativo GIT-41 + patches 2–15 originais + edge enxuto.

--agent integracao-git --onda onda-despertador-0218
