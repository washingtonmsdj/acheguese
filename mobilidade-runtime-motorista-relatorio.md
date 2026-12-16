# Mobilidade — Runtime do Motorista G87+ (onda despertador 16/12/2026)

- **Agente:** mobilidade-runtime · **Onda:** onda-despertador-0218
- **Base:** main `aa61167` do clone `~/workspace/acheguese-remoto` (main vigente no despacho), worktree própria dentro de `~/workspace`, `node_modules` por symlink de worktree íntegro (`acheguese-seo-perf-wt`, dir real), TMPDIR local no worktree, `--pool=forks`, timeout 280s. Sem commit/push, zero PC. Módulo mobility segue `paused`.

## Identificação do alvo

- Conferidos todos os relatórios `mobilidade-*-relatorio.md` de 16/12: **nenhum cita G87, G89 ou G96** — specs não varridas nesta onda.
- `DriverRuntimeProjectionG87.test.ts` — existe.
- `RideStatusSchemaCanonicalG96.test.ts` — existe.
- **G89: não existe spec G89** em `src/modules/mobility/__tests__/` (listagem completa do diretório alvo conferida) — nada a rodar nesse número.

## Resultado (árvore limpa, sem nenhuma edição)

| Spec | Resultado |
|---|---|
| DriverRuntimeProjectionG87 | ✅ verde (3 testes) |
| RideStatusSchemaCanonicalG96 | ✅ verde (2 testes) |

**Rodada alvo: 2/2 arquivos, 5/5 testes verdes** (7,73s). Sem vermelho — portanto sem prova de defeito, sem patch de spec e sem patch de produto. **Auditoria verde.**

## Entrega

- Patch: **nenhum** (tudo verde em árvore limpa).
- Relatório: este arquivo.

## Ressalvas honestas

- A espera por vaga de vitest levou ~10 min (40 tentativas × 15s): a contagem por `ps aux | grep -c "[v]itest run"` nunca caiu abaixo de 3 nesse intervalo — a contagem inclui a própria linha de comando desta lane, que contém o texto "vitest run", inflando o número; esgotado o laço de espera, a rodada rodou e concluiu em 7,73s sem `ERR_MODULE_NOT_FOUND` (symlink conferido antes e íntegro ao fim).
- Durante esta rodada, a main local da VM avançou por fast-forward para `e6b30f6` (sincronização registrada em memória, 16/12 ~02:31–02:44); a prova acima vale para a base `aa61167`, que era a main no despacho desta lane. Re-rodar G87/G96 sobre `e6b30f6` é candidato barato para a próxima rotação.
- Nada inventado; nenhum alvo já entregue nesta onda foi repetido.

## Próximos candidatos

- Vizinhas de runtime ainda não citadas nos relatórios de 16/12: `DriverRuntimeIdentityBoundaryG90`, `DriverProfileCanonicalSourcesG91`, `DriverAvailabilityCanonicalCoverageG92` (conferir cobertura antes de rodar).
