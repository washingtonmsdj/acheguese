# Integração GIT-38 — pilha de mobilidade estendida para 12 patches (onda despertador, 16/12/2026)

Agente: integracao-git. SSOT lida antes de começar (arquivo em `acheguese-arquivo-finalizacao-2026-12-13/raiz/SSOT-REGRAS-ACHEGUESE.md`); relatório da GIT-37 lido. **Integração só local, sem commit/push, zero uso do PC** — main intacta.

## Tarefa
Estender a pilha provada da GIT-37 (mesma ordem, 9 patches) com os 3 patches entregues depois que ela começou, nesta ordem: `mobilidade-entregas-g69g82.patch`, `mobilidade-aposentadorias.patch`, `mobilidade-admin-realtime.patch`.

## Base e método
- Main conferida na hora: **`aa61167`** (`aa611678b5e19e264ce3918ed697ab8b2c411fc9`) — igual à base da GIT-37.
- Worktree descartável própria `git38-wt` (detached em `aa61167`, dentro de `~/workspace`), TMPDIR local, `git apply --check` + `git apply` **da raiz**, nenhum patch editado nem forçado, nenhum install.
- `node_modules` por symlink: começou com `acheguese-mob-passageiro-wt` (íntegro na conferência inicial, `.bin/vitest` presente; `mob2-wt` não usado). **No meio do trabalho essa lane fechou e removeu a própria worktree** — o symlink ficou pendurado e a 1ª tentativa da regressão morreu com `ERR_MODULE_NOT_FOUND` (prova de ambiente, não de código). Symlink reapontado para `acheguese-a11y-wt-pc` (íntegro) e a regressão refeita do zero, verde.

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
| 10 | `mobilidade-entregas-g69g82.patch` (inclui a linha de produto no worker `send-emergency-email`) | ✅ | ✅ |
| 11 | `mobilidade-aposentadorias.patch` | ✅ | ✅ |
| 12 | `mobilidade-admin-realtime.patch` | ✅ | ✅ |

**Os 12 aplicam limpos em sequência, sem nenhum conflito** — ordem do brief mantida integralmente. Árvore final: **77 entradas** de status, 68 arquivos rastreados alterados, 480+/200−.

## Specs dos 3 patches novos na árvore combinada — VERDES
Rodada única, `--pool=forks`, timeout 280s, TMPDIR local (no disparo havia 1 vitest de outra lane ativo — esta foi a 2ª, dentro do teto de 3):

- Entregas G69–G82 (8 arquivos): TerminalRaceG75 6/6, IdempotencyG76 8/8, ProviderWebhookG77 8/8, ProviderPayloadG78 8/8, SingleAuthorityG79 7/7, AutonomousG80 6/6, HandoffG81 10/10, RetryG82 8/8 — **61/61**
- Aposentadorias (5 arquivos): GlobalRideScanRetirementG130 3/3, LegacySharedMobilityTypesG94 3/3, DriverPlanSchemaRetirementG95 3/3, MobilityCanonicalRideStatusWritesG62 5/5, MobilidadeQueryPurityG142 1/1 — **15/15**
- Admin realtime (5 arquivos): AdminRealtimeMobilityAuthorityG100 4/4, AdminRealtimeResponseTimeG108 3/3, AdminRealtimeRideProjectionG110 4/4, AdminRealtimeRideSeparationG111 4/4, AdminRealtimeDriverSeparationG112 4/4 — **19/19**

**Total da rodada: 18 arquivos, 95/95 testes passados** — confere com as somas individuais das 3 lanes (61+15+19).

## Regressão curta da pilha (GIT-37) na árvore de 12 — VERDE
8 arquivos, um por área da pilha anterior, `--pool=forks`, timeout 280s: MobilityDeliveryCompletionAtomicG70 8/8, MobilityDeliveryVerificationFailClosedG69 2/2, MobilityAdminMfaAuthorityG84 5/5, AdminMobilityAnalyticsAuthorityG103 4/4, AdminDriverDetailAuthorityG85 3/3, MobilityCanonicalOnboardingRoutes 3/3, DriverActivityReadOwnershipG145 3/3, MobilityLifecycleSingleAuthorityG64 5/5 — **33/33**.

## Conclusão
**Pilha de mobilidade PROVADA com 12 patches sobre `aa61167`:** quando o dono liberar a integração, aplicar os 12 na ordem da tabela acima — nenhum conflito, specs dos 3 patches novos verdes na árvore combinada e regressão curta da pilha anterior verde.

## Pendentes para a GIT-39 (entregues durante esta integração — NÃO incluídos, por regra do brief)
- `mobilidade-painel-motorista.patch` (05:32 UTC)
- `mobilidade-passageiro-onda-1612-link-publico-localizacao.patch` (05:34 UTC)
- `mobilidade-motoboy-g88.patch` (05:34 UTC)
- Observado, fora do escopo desta pilha: `integracao-onda1612-cumulativo.patch` (05:33 UTC), cumulativo de outra frente de integração.

## Estado final e ressalvas
- Main local intacta em `aa61167`, sem commit/push; worktree `git38-wt`, symlink e TMPDIR removidos; sem Vite/preview, sem `tsc` de projeto, sem build, sem varredura na raiz, sem install.
- Ressalva honesta: a regressão da pilha anterior foi curta (8 arquivos representativos, não os 15 da GIT-37); a rodada ampla completa continua sendo passo do CI remoto pós-liberação.
- Pendente (não desta lane): aplicação/commit na main segue travada pela SSOT até liberação do dono.

--agent integracao-git --onda onda-despertador-0218
