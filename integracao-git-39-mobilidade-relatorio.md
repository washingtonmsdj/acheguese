# Integração GIT-39 — pilha de mobilidade estendida para 15 patches (onda despertador, 16/12/2026)

Agente: integracao-git. SSOT lida antes de começar (arquivo em `acheguese-arquivo-finalizacao-2026-12-13/raiz/SSOT-REGRAS-ACHEGUESE.md`); relatório da GIT-38 lido. **Integração só local, sem commit/push, zero uso do PC.**

## Tarefa
Estender a pilha provada da GIT-38 (mesma ordem, 12 patches) com os 3 pendentes registrados por ela: `mobilidade-painel-motorista.patch`, `mobilidade-passageiro-onda-1612-link-publico-localizacao.patch`, `mobilidade-motoboy-g88.patch`.

## Base e método
- Base: **`aa61167`** (`aa611678b5e19e264ce3918ed697ab8b2c411fc9`) — mesma base provada da GIT-38; worktree descartável própria `git39-wt` (detached em `aa61167`, dentro de `~/workspace`), TMPDIR local, `git apply --check` + `git apply` **da raiz**, nenhum patch editado nem forçado, nenhum install.
- `node_modules` por symlink de `acheguese-a11y-wt-pc` (íntegro, `.bin/vitest` presente). Sem `ERR_MODULE_NOT_FOUND` nesta rodada — symlink válido do início ao fim.

## Apply-check EM SEQUÊNCIA — resultado

| # | Patch | Check | Apply |
|---|---|---|---|
| 1 | `integracao-git-34-cumulativo.patch` (rota GIT-36) | ✅ | ✅ |
| 2 | `mobilidade-onda-pc-duracao-formatada.patch` (rota GIT-36) | ✅ | ✅ |
| 3 | `mobilidade2-onda-pc-g64-spec-formatters.patch` (rota GIT-36) | ✅ | ✅ |
| 4 | `mobilidade-disponibilidade2-onda-despertador-0218.patch` | ✅ | ✅ |
| 5 | `mobilidade-entregas.patch` | ✅ | ✅ |
| 6 | `mobilidade-onboarding-cadastro.patch` | ✅ | ✅ |
| 7 | `mobilidade-seguranca-g84-aperto-onda-despertador-0218.patch` | ✅ | ✅ |
| 8 | `mobilidade-admin-analytics-2.patch` | ✅ | ✅ |
| 9 | `mobilidade-diretorio-motoristas.patch` | ✅ | ✅ |
| 10 | `mobilidade-entregas-g69g82.patch` | ✅ | ✅ |
| 11 | `mobilidade-aposentadorias.patch` | ✅ | ✅ |
| 12 | `mobilidade-admin-realtime.patch` | ✅ | ✅ |
| 13 | `mobilidade-painel-motorista.patch` (novo) | ✅ | ✅ |
| 14 | `mobilidade-passageiro-onda-1612-link-publico-localizacao.patch` (novo) | ✅ | ✅ |
| 15 | `mobilidade-motoboy-g88.patch` (novo) | ✅ | ✅ |

**Os 15 aplicam limpos em sequência, sem nenhum conflito** — ordem do brief mantida integralmente. Árvore final: **82 entradas** de status.

## Sobreposição painel-motorista × motoboy-g88 — NÃO há conflito de apply; semântica provada verde
- Os dois patches tocam a mesma spec G88 **indiretamente**, mas arquivos diferentes: o painel altera os componentes `DriverStatsCard.tsx`/`DriverStatsCompact.tsx` (passa a resolver o perfil de motorista por `activeProfile.profileType === "driver"` com fallback), e o motoboy-g88 altera só a spec `DriverStatsSemanticsG88.test.ts` (troca a expectativa de `activeProfile.profileType === "driver"` para `getProfileByType(activeProfile.userId, "driver")`).
- Como não há interseção de arquivos/hunks, o motoboy-g88 aplicou limpo **sobre** o painel-motorista na ordem do brief — não foi preciso provar ordem alternativa nem forçar nada.
- A compatibilidade semântica foi provada pela spec: após os dois patches, os componentes mantêm `getProfileByType(activeProfile.userId, "driver")` no ramo de fallback, e a spec G88 atualizada passa (abaixo).

## Specs alvo dos 3 patches novos na árvore combinada — VERDES
Rodada única, `--pool=forks`, timeout 280s, TMPDIR local (0 vitest de node rodando na VM no disparo — dentro do teto de 3):

- `DriverStatsSemanticsG88.test.ts` (spec alvo do painel-motorista e do próprio motoboy-g88; a spec já existe na base `aa61167`): **5/5**
- `SafetyRideShareLocationGate.spec.ts` (spec nova do patch do passageiro, link público/localização): **8/8**

**Total: 2 arquivos, 13/13 testes passados.**

## Conclusão
**Pilha de mobilidade PROVADA com 15 patches sobre `aa61167`:** quando o dono liberar a integração, aplicar os 15 na ordem da tabela acima — nenhum conflito, specs alvo dos 3 patches novos verdes na árvore combinada (incl. a prova semântica da sobreposição G88).

## Pendente para a GIT-40 (entregue durante esta integração — NÃO incluído, por regra do brief)
- `mobilidade-edge-inventario.patch` (05:38 UTC, durante esta rodada)

## Estado final e ressalvas
- Sem commit/push meus; worktree `git39-wt`, symlink e TMPDIR removidos; sem Vite/preview, sem `tsc` de projeto, sem build, sem varredura na raiz, sem install.
- Ressalva honesta 1: rodei só as specs alvo dos 3 patches novos (2 arquivos, 13 testes), como manda o brief; a regressão da pilha anterior (provada na GIT-38 com 95/95 + 33/33 sobre a mesma base e mesma ordem de 12) não foi repetida nesta rodada.
- Ressalva honesta 2: no fechamento, o HEAD da main local de `acheguese-remoto` aparecia em `e6b30f6` (estava em `aa61167` na conferência da GIT-38) — movimento de outra frente durante a janela, não desta lane; a pilha acima foi provada sobre `aa61167` e deve ser revalidada se a base oficial mudar.
- Pendente (não desta lane): aplicação/commit na main segue travada pela SSOT até liberação do dono.

--agent integracao-git --onda onda-despertador-0218
