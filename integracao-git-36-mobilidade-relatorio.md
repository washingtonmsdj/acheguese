# Integração GIT-36 — rota recomendada pela GIT-35 provada (onda despertador, 16/12/2026)

Agente: integracao-git. SSOT lida antes de começar (arquivo vigente em `acheguese-arquivo-finalizacao-2026-12-13/raiz/SSOT-REGRAS-ACHEGUESE.md`); relatórios GIT-35 e GIT-34 lidos. **Integração só local, sem commit/push, zero uso do PC** — main intacta.

## Tarefa
Provar a rota recomendada pela GIT-35 sobre a main atual: cumulativo GIT-34 + patches de mobilidade nº 2 e nº 3, **sem** reaplicar os isolados de autoridade/pricing (já contidos no cumulativo).

## Base
- Main conferida na hora: **`aa61167`** (`aa611678b5e19e264ce3918ed697ab8b2c411fc9`) — igual à base da GIT-35.

## Apply-check EM SEQUÊNCIA — resultado
Worktree descartável própria (`git36-wt`, detached em `aa61167`), `git apply --check` + `git apply` **da raiz**, nesta ordem:

| # | Patch | Check | Apply |
|---|---|---|---|
| 1 | `integracao-git-34-cumulativo.patch` (56 arquivos) | ✅ | ✅ |
| 2 | `mobilidade-onda-pc-duracao-formatada.patch` (nº 2) | ✅ | ✅ |
| 3 | `mobilidade2-onda-pc-g64-spec-formatters.patch` (nº 3) | ✅ | ✅ |

**Os 3 aplicam limpos em sequência, sem conflito** — árvore final: **61 entradas** de status (56 do cumulativo + 2 do nº 2 + 3 do nº 3, sem sobreposição), 52 arquivos rastreados alterados, 414+/164−. Nenhum patch editado nem forçado; isolados de autoridade/pricing **não** reaplicados, como mandava o brief.

## Specs alvo de mobilidade na árvore resultante — VERDES
Uma rodada só, `--pool=forks`, timeout 280s, TMPDIR local do worktree, `node_modules` por symlink de worktree vizinha (removido ao fechar). No disparo havia 2 rodadas de vitest de outras lanes ativas — esta foi a 3ª, dentro do teto:

- `MobilityAvailabilityAuthority.test.ts` — **1/1** ✅ (via cumulativo)
- `mobility-pricing-facade-ssot.test.ts` — **3/3** ✅ (via cumulativo)
- `AdminNotificationsMobilityQueryExhaustiveOndaPc.spec.ts` — **12/12** ✅ (via cumulativo; spec de mobilidade do admin, bônus além dos 15 da GIT-35)
- `mobilityHelpersDuration.spec.ts` — **3/3** ✅ (nº 2)
- `MobilityLifecycleSingleAuthorityG64.test.ts` — **5/5** ✅ (nº 3)
- `formatters.spec.ts` (Rotas) — **3/3** ✅ (nº 3)

**Total: 6 arquivos, 27/27 testes passados** (~13s de vitest).

## Conclusão
**Rota da GIT-35 PROVADA sobre `aa61167`:** quando o dono liberar a integração, basta aplicar o cumulativo GIT-34 + nº 2 + nº 3 (3 passos, nessa ordem) — os isolados de autoridade e pricing já estão dentro do cumulativo e não devem ser reaplicados.

## Estado final e ressalvas
- Main local intacta em `aa61167`, sem commit/push; worktree `git36-wt`, symlink e TMPDIR removidos; sem Vite/preview, sem `tsc` de projeto, sem build, sem varredura na raiz.
- Ressalva honesta: só as specs alvo de mobilidade rodaram (por desenho da tarefa); as demais specs da árvore cumulativa (comunidade, busca, acessibilidade, segurança etc.) seguem com a prova individual das lanes/GIT-33 — a rodada ampla completa continua sendo passo do CI remoto pós-liberação.
- Pendente (não desta lane): aplicação/commit na main segue travada pela SSOT até liberação do dono.

--agent integracao-git --onda onda-despertador-0218
