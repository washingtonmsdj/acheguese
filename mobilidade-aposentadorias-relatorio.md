# Mobilidade — lane Aposentadorias/Pureza (onda despertador 16/12/2026)

Base: main atual do clone (`aa61167`), worktree própria em `~/workspace`, `node_modules` por symlink de `acheguese-a11y-wt-pc`, `--pool=forks`, rodada alvo só com os 5 arquivos. Sem commit/push, zero PC. Módulo mobility segue `paused`.

## Varredura alvo (árvore limpa)

| Spec | Resultado |
|---|---|
| GlobalRideScanRetirementG130 | verde |
| LegacySharedMobilityTypesG94 | verde |
| DriverPlanSchemaRetirementG95 | verde |
| MobilityCanonicalRideStatusWritesG62 | verde |
| MobilidadeQueryPurityG142 | **vermelho-antes: 1 falha** (total da rodada: 14/15 testes) |

## Defeito provado e arbitragem

- **Vermelho-antes** (árvore limpa, sem nenhuma edição): G142 falhava em `expect(queryBlock).not.toContain("setActiveRide(")`.
- **Conferência contra a fonte** (`src/modules/mobility/hooks/useMobilidade.ts`): a `queryFn` (linhas 87–90) é pura — só retorna `getUserRides(user.id)`. O `setActiveRide(...)` está no `useEffect` das linhas 95–97, exatamente o padrão que a spec quer garantir (ela mesma exige esse `useEffect` nas asserções seguintes).
- **Veredito: spec defasada, não defeito de produto.** A janela de extração da spec ia de `queryKey: MOBILITY_QUERY_KEYS.rides` até `useRideRealtime({`, e o layout atual do hook coloca o `useEffect` entre o `useQuery` e o `useRideRealtime` — a janela passou a englobar o `useEffect` e a asserção virou impossível.

## Correção (patch mínimo, só na spec)

- `mobilidade-aposentadorias.patch`: 1 linha em `MobilidadeQueryPurityG142.test.ts` — o fim da janela passa a ser o início do `useEffect(() => {`, delimitando o bloco à chamada `useQuery`. Intenção e demais asserções intactas; nenhum arquivo de produto tocado.

## Provas

- Verde pós-correção: rodada alvo completa com os 5 arquivos — **5/5 arquivos, 15/15 testes** (`--pool=forks`, timeout 280s).
- Apply-check (SSOT): patch aplica limpo na base `aa61167` a partir da raiz, arquivo byte a byte idêntico, spec verde na árvore aplicada (1/1).
- Worktrees da lane e symlinks removidos ao fechar; nenhum processo Vite/preview aberto; nenhum `tsc` de projeto inteiro nem build na VM.

## Ressalvas / próximos candidatos

- As outras 4 specs de aposentadoria estão verdes na main atual — nada a corrigir nelas.
- Ressalva honesta: a correção assume o layout atual do hook (o `useEffect` logo após o `useQuery`); se o hook for reordenado de novo, a janela precisa ser revista — a asserção de pureza em si continua válida.
