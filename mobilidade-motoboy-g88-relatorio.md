# Mobilidade — Motoboy: read models privados e estatísticas do motorista (G73/G74, G87, G88, G126, G127)

- Lane: mobilidade-motoboy · Onda: onda-mob-motoboy-1612 (16/12/2026)
- Base: main atual `aa61167` do clone `~/workspace/acheguese-remoto`, worktree própria dentro de `~/workspace` (removida ao fechar), TMPDIR local do worktree, `--pool=forks --maxWorkers=1`, sem commit/push, zero PC. Módulo mobility segue `paused`; nada inventado.

## Superfície (não coberta pelas lanes em voo)

Cluster do motorista/motoboy deixado fora das varreduras de hoje: a lane de entregas G69–G82 registrou explicitamente `MobilityDriverPrivateReadModelsG73G74` como fora do alvo dela ("read models do motorista — candidata da sua própria lane"). Alvo desta onda (5 specs): **MobilityDriverPrivateReadModelsG73G74, DriverRuntimeProjectionG87, DriverStatsSemanticsG88, DriverRideCardActionPolicyG126, DriverDashboardLifecycleStatsG127**. Sem sobreposição: onboarding (G86/G90/G91/G142/rotas), disponibilidade (G83/G92/G145/G151/Location), entregas (G69/G70/G75–G82/G124), diretório/admin (G85/G97–G116) e read models de corrida (G137–G140) ficaram fora.

## Vermelho-antes (árvore limpa)

**1 arquivo falhando, 22/23 testes verdes.** G73/G74, G87, G126 e G127 verdes desde o início (auditoria verde nelas, sem patch). Só `DriverStatsSemanticsG88` falhou, num único teste: "resolves a driver from the canonical session user/profile identity" exigia o literal `activeProfile.profileType === "driver"` em `DriverStatsCompact.tsx` e `DriverStatsCard.tsx`.

## Veredito: spec defasada (não é defeito de produto)

Provado por varredura da base inteira: `profileType === "driver"` **não aparece em nenhum arquivo de produto** de `src/modules/mobility`. O padrão canônico vigente de resolução do perfil de motorista a partir do usuário da sessão é `profileService.getProfileByType(userId, "driver")` — é o que usam `DriverService.ts:82`, `MobilityRuntimeService.ts:124` e o irmão `DriverSuspensionAlert.tsx:61` (lido pela mesma spec G88, verde). Os dois componentes de estatísticas seguem exatamente esse padrão: guardam `!activeProfile?.id || !activeProfile.userId → null` e resolvem `(await profileService.getProfileByType(activeProfile.userId, "driver"))?.id ?? null`. A intenção da spec (identidade canônica sessão→usuário→perfil de motorista, nunca resolver pelo `activeProfile.id`) está cumprida e travada pelas outras duas asserções do mesmo teste, que já passavam.

## Correção na raiz (patch mínimo, só a spec)

- `mobilidade-motoboy-g88.patch` (1 arquivo, 1 linha): em `DriverStatsSemanticsG88.test.ts`, a asserção defasada vira `getProfileByType(activeProfile.userId, "driver")` — a forma canônica real, presente nos dois componentes. Intenção preservada e trava mais forte (fixa a chamada canônica exata, não um check de tipo que nenhum código usa). Nenhum arquivo de produto tocado; só a spec G88 lê esses dois componentes nos testes (conferido por grep).

## Provas

- Verde pós-patch: **5 arquivos, 23/23 testes** na worktree da lane.
- Apply-check (SSOT): patch aplica limpo (`git apply --check` OK) sobre worktree nova na base `aa61167`, arquivo **byte a byte idêntico** (`cmp`) e spec **5/5 verde** na árvore aplicada.
- Incidente de ambiente (não é defeito): a 1ª rerodada falhou com `ERR_MODULE_NOT_FOUND` porque a worktree vizinha dona do `node_modules` emprestado (`wt-mob-painel-motorista`) foi removida ao fechar a lane dela; symlink reapontado pra `acheguese-mob-passageiro-wt` (mesma base `aa61167`, 457 pacotes) e a rodada definitiva foi limpa.
- Sem `tsc` de projeto, sem build, sem preview; no máx. 1 vitest desta lane por vez; worktrees e symlink removidos ao fechar.

## Próximos candidatos / ressalvas

- Demais specs do motorista ainda não varridas nesta base (ex.: G93–G95, G107, DriverReaderConsolidationG107, LegacySharedMobilityTypesG94) — fila natural da próxima onda da lane, **não aberta** por ordem do dono (onda parando; só a auditoria de sincronização continua).
- Specs de texto-fonte (`toContain` sobre arquivos) quebram em bloco quando o produto evolui de forma intencional — mesmo padrão das lanes irmãs de hoje.

--agent mobilidade-motoboy --onda onda-mob-motoboy-1612
