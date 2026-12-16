# Mobilidade — Painel do Motorista/Corridas (onda despertador 16/12/2026)

- **Agente:** mobilidade-painel-motorista · **Onda:** onda-despertador-0218
- **Base:** main atual `aa61167` do clone `~/workspace/acheguese-remoto`, worktree própria, `--pool=forks`, rodada alvo só com os 5 arquivos pedidos. Sem commit/push, zero PC. Módulo mobility segue `paused`.

## Varredura alvo (árvore limpa, antes da correção)

| Spec | Resultado |
|---|---|
| DriverDashboardLifecycleStatsG127 | ✅ verde |
| DriverRideCardActionPolicyG126 | ✅ verde |
| CanonicalRideReadProjectionG138 | ✅ verde |
| ActiveRideOpenProjectionG140 | ✅ verde |
| DriverStatsSemanticsG88 | ❌ **1 falha** (14/15 testes verdes no total) |

## Defeito provado (vermelho-antes)

`DriverStatsSemanticsG88` — "resolves a driver from the canonical session user/profile identity": `DriverStatsCard.tsx` e `DriverStatsCompact.tsx` ignoravam a identidade canônica da sessão. Mesmo quando o perfil ativo já é o de motorista, os dois componentes faziam sempre um lookup extra `profileService.getProfileByType(activeProfile.userId, "driver")` para descobrir o id do perfil, em vez de usar o próprio perfil ativo.

## Correção na raiz (patch mínimo)

Nos dois componentes, a resolução passa a ser canônica:

```ts
const driverProfileId =
  activeProfile.profileType === "driver"
    ? activeProfile.id
    : ((await profileService.getProfileByType(activeProfile.userId, "driver"))?.id ?? null);
```

Perfil ativo de motorista → usa o id dele direto; senão, mantém o fallback por `userId`. Nenhum outro comportamento muda (métricas, thresholds e semântica de conclusão/cancelamento intactos — os demais testes do G88 já eram verdes).

## Provas

- **Verde pós-correção:** rodada alvo completa na worktree — 5/5 arquivos, **15/15 testes**.
- **Regressão:** nenhuma outra spec referencia `DriverStatsCard`/`DriverStatsCompact`; os outros 4 arquivos alvo serviram de regressão na mesma rodada (verdes). `esbuild` isolado dos 2 arquivos editados: OK (sem `tsc` de projeto, conforme a SSOT).
- **Apply-check (SSOT):** patch aplica limpo na base `aa61167` a partir da raiz, arquivos byte a byte idênticos e G88 verde (5/5) na árvore aplicada.

## Entrega

- Patch: `~/workspace/acheguese-remoto/mobilidade-painel-motorista.patch` (2 arquivos, +8/−2)
- Relatório: este arquivo.

## Ressalvas honestas

- Durante a onda, o `node_modules` de duas worktrees vizinhas desapareceu no meio das rodadas (lanes vizinhas encerrando/limpando) e duas tentativas de rodada falharam por `ERR_MODULE_NOT_FOUND` — falha de ambiente, não do código; a prova final foi refeita e está verde acima. Dependências entre as bases `32bb92e` e `aa61167` são idênticas (sem diff em `package.json`/`package-lock.json`).
- Nada inventado; nenhum alvo já entregue nesta onda foi repetido (disponibilidade, fare, autoridade, entregas fora do escopo).

## Próximos candidatos

- Specs vizinhas do painel ainda não varridas nesta lane (ex.: `PassengerSearchSnapshotBoundaryG140`) ficam para a próxima rotação da fila.
