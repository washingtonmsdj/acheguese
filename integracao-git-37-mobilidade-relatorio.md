# Integração GIT-37 — pilha completa de mobilidade provada (onda despertador, 16/12/2026)

Agente: integracao-git. SSOT lida antes de começar (arquivo vigente em `acheguese-arquivo-finalizacao-2026-12-13/raiz/SSOT-REGRAS-ACHEGUESE.md`); relatórios GIT-36 e segurança G84-aperto lidos. **Integração só local, sem commit/push, zero uso do PC** — main intacta.

## Tarefa
Sobre a main atual, montar a pilha completa: rota GIT-36 (cumulativo GIT-34 + duração formatada + G64 spec/formatters) seguida dos 6 patches novos desta onda, com apply-check em sequência de cada um.

## Base
- Main conferida na hora: **`aa61167`** (`aa611678b5e19e264ce3918ed697ab8b2c411fc9`) — igual à base da GIT-36.

## Apply-check EM SEQUÊNCIA — resultado
Worktree descartável própria (`git37-wt`, detached em `aa61167`, dentro de `~/workspace`), `node_modules` por symlink da worktree íntegra `acheguese-mob-aposentadorias-wt` (conferida antes: `.bin/vitest` presente; `mob2-wt` não usado, como mandava o brief), TMPDIR local, `git apply --check` + `git apply` **da raiz**:

| # | Patch | Check | Apply |
|---|---|---|---|
| 1 | `integracao-git-34-cumulativo.patch` (rota GIT-36) | ✅ | ✅ |
| 2 | `mobilidade-onda-pc-duracao-formatada.patch` (rota GIT-36) | ✅ | ✅ |
| 3 | `mobilidade2-onda-pc-g64-spec-formatters.patch` (rota GIT-36) | ✅ | ✅ |
| 4 | `mobilidade-disponibilidade2-onda-despertador-0218.patch` | ✅ | ✅ |
| 5 | `mobilidade-entregas.patch` | ✅ | ✅ |
| 6 | `mobilidade-onboarding-cadastro.patch` | ✅ | ✅ |
| 7 | `mobilidade-seguranca-g84-aperto-onda-despertador-0218.patch` (cumulativo da lane de segurança) | ✅ | ✅ |
| 8 | `mobilidade-admin-analytics-2.patch` | ✅ | ✅ |
| 9 | `mobilidade-diretorio-motoristas.patch` | ✅ | ✅ |

**Os 9 aplicam limpos em sequência, sem nenhum conflito** — a ordem sugerida no brief foi mantida integralmente, sem ajuste. Árvore final: **70 entradas** de status, 61 arquivos rastreados alterados, 460+/192−. Nenhum patch editado nem forçado. O isolado `mobilidade-seguranca-autoridade-onda-despertador-0218.patch` **não** foi reaplicado (já está dentro do cumulativo G84, passo 7), como mandava o brief.

## Specs alvo de mobilidade na árvore resultante — VERDES
Uma rodada só, `--pool=forks`, timeout 280s, TMPDIR local do worktree. No disparo havia 1 rodada de vitest de outra lane ativa — esta foi a 2ª, dentro do teto de 3:

- Rota GIT-36 (6 arquivos): `MobilityAvailabilityAuthority` 1/1, `mobility-pricing-facade-ssot` 3/3, `AdminNotificationsMobilityQueryExhaustiveOndaPc` 12/12, `mobilityHelpersDuration` 3/3, `MobilityLifecycleSingleAuthorityG64` 5/5, `formatters` (Rotas) 3/3
- Disponibilidade2: `directReadProjections` 8/8, `DriverActivityReadOwnershipG145` 3/3
- Entregas: `MobilityDeliveryCommandAuthority` 1/1, `MobilityDeliveryCompletionAtomicG70` 8/8, `MobilityDeliveryVerificationFailClosedG69` 2/2
- Onboarding: `MobilityCanonicalOnboardingRoutes` 3/3
- Segurança G84: `MobilityAdminMfaAuthorityG84` 5/5
- Admin analytics 2: `AdminMobilityAnalyticsAuthorityG103` 4/4
- Diretório motoristas: `AdminDriverDetailAuthorityG85` 3/3

**Total: 15 arquivos, 64/64 testes passados** (~91s de vitest).

## Conclusão
**Pilha completa de mobilidade PROVADA sobre `aa61167`:** quando o dono liberar a integração, aplicar os 9 patches na ordem da tabela acima (3 da rota GIT-36 + 6 novos) — nenhum conflito, todas as specs de mobilidade alteradas pela pilha verdes na árvore combinada.

## Estado final e ressalvas
- Main local intacta em `aa61167`, sem commit/push; worktree `git37-wt`, symlink e TMPDIR removidos; sem Vite/preview, sem `tsc` de projeto, sem build, sem varredura na raiz, sem install.
- Ressalva honesta: rodaram só as specs alvo de mobilidade alteradas pela pilha (por desenho da tarefa); as demais specs do cumulativo GIT-34 (comunidade, busca, acessibilidade, segurança etc.) seguem com a prova individual das lanes/GIT-33 — a rodada ampla completa continua sendo passo do CI remoto pós-liberação.
- Pendente (não desta lane): aplicação/commit na main segue travada pela SSOT até liberação do dono.

--agent integracao-git --onda onda-despertador-0218
