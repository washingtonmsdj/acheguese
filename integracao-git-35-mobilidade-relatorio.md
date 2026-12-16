# Integração GIT-35 — só mobilidade (onda despertador, 16/12/2026 02:18 -03)

Agente: integracao-git. SSOT lida antes de começar (caminho vigente arquivado em `acheguese-arquivo-finalizacao-2026-12-13/raiz/`; o antigo `acheguese-remoto/SSOT-REGRAS-ACHEGUESE.md` não existe mais). Relatórios GIT-34 e das 3 lanes de mobilidade lidos. **Integração só local, sem commit/push, zero uso do PC** — main intacta.

## Mudança de base desde a GIT-34
- Main atual do clone: **`aa61167`** (não mais `32bb92e`). Os 8 commits novos são só de migrations/workflows Supabase — **diff vazio** entre `32bb92e..aa61167` nos 7 arquivos-alvo destes patches, por isso a re-verificação era esperada limpa, mas foi refeita de verdade.

## Apply-check EM SEQUÊNCIA — resultado
Worktree descartável própria (`git35-wt`, detached em `aa61167`), `git apply --check` + `git apply` **da raiz**, nesta ordem:

| # | Patch | Check | Apply |
|---|---|---|---|
| 1 | `mobilidade-onda-pc-autoridade-disponibilidade.patch` (1.049 B) | ✅ | ✅ |
| 2 | `mobilidade-onda-pc-duracao-formatada.patch` (2.723 B) | ✅ | ✅ |
| 3 | `mobilidade2-onda-pc-g64-spec-formatters.patch` (5.100 B) | ✅ | ✅ |
| 4 | `acheguese-qualidade-mobility-pricing-test.patch` (1.214 B, na raiz de `~/workspace` — existe) | ✅ | ✅ |

**Os 4 aplicam limpos em sequência, sem conflito entre si** — árvore final: 5 arquivos modificados + 2 novos, 46+/13− nos rastreados. Nenhum patch foi editado nem forçado.

## Specs alvo na árvore aplicada — VERDES
Uma rodada só, `--pool=forks`, timeout 280s, TMPDIR local do worktree, `node_modules` por symlink de worktree vizinha (removido ao fechar):

- `MobilityAvailabilityAuthority.test.ts` — **1/1** ✅
- `mobilityHelpersDuration.spec.ts` — **3/3** ✅
- `MobilityLifecycleSingleAuthorityG64.test.ts` — **5/5** ✅ (o vermelho de base citado na onda-pc 2 some com o patch nº 3, como previsto pela lane)
- `formatters.spec.ts` (Rotas) — **3/3** ✅
- `mobility-pricing-facade-ssot.test.ts` — **3/3** ✅

**Total: 5 arquivos, 15/15 testes passados** (~25s de vitest).

## Estado final e ressalvas
- Main local intacta em `aa61167`, sem commit/push; worktree `git35-wt` e symlink removidos; sem Vite/preview, sem `tsc` de projeto, sem build, sem varredura na raiz. VM no fechamento: ~1,7 GB disponíveis, load ~11 (subindo por outras frentes da onda, não por esta lane — a rodada de vitest já tinha encerrado).
- **Pendente (não desta lane):** aplicação/commit destes patches na main segue travada pela SSOT até liberação do dono — os 4 estão prontos e agora re-provados sobre a main atual; podem entrar quando liberado, **mas não junto do cumulativo GIT-34**: esse cumulativo já contém 2 destes 4 (o nº 1 autoridade era o nº 5 da GIT-34; o nº 4 pricing era o nº 1 da GIT-34) — aplicar os dois conjuntos em sequência duplicaria esses hunks. Na liberação, escolher: cumulativo GIT-34 + nºs 2 e 3 desta rodada, OU os 4 desta rodada isolados.
- Próximo candidato natural da lane: re-verificar o cumulativo GIT-34 sobre `aa61167` quando o dono liberar a integração.

--agent integracao-git --onda onda-despertador-0218
