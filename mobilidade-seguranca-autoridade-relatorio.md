# Mobilidade — Segurança/Autoridade Admin — onda despertador 02:18 (16/12/2026)

Lane: `mobilidade-seguranca` · Base: main `aa61167` (clone `~/workspace/acheguese-remoto`), worktree própria, `--pool=forks`, sem commit/push, zero PC. Módulo mobility segue `paused`.

## Varredura alvo (5 specs, 9 testes)
`MobilityAdminMfaAuthorityG84`, `MobilityAdminCancellationAuthority`, `MobilityAdminRedispatchAuthority`, `MobilityAtomicTransitionAuthority`, `MobilityAuditBrokerAuthority` — todas em `src/modules/mobility/__tests__/`.

## Vermelho-antes (árvore limpa)
4/5 arquivos verdes; **1 falha** em `MobilityAdminMfaAuthorityG84` > "requires AAL2 for pure admin mobility commands": `expected '' to contain 'await requireAdminMfa('`.

## Causa raiz
Defeito **da spec, não do produto**. O par de corte era `handleUpdateFailedDeliveryResolution(` → `handleAcceptRide(`. No broker atual (`supabase/functions/mobility-rpc/index.ts`), `handleAcceptRide` está na linha 741 e `handleUpdateFailedDeliveryResolution` na linha 974 — o marcador de fim precede o de início, `sliceBetween` retorna `''`. O handler real está correto: `await requireAdminMfa(` é a primeira instrução do handler (linha 979, `"updateFailedDeliveryResolution"`).

## Correção (patch mínimo, 1 linha, só na spec)
Marcador de fim do par trocado para a próxima função do arquivo após o handler: `function isDriverLicenseExpiryCurrent(` — corte mais justo, sem abranger outros handlers com MFA que mascarariam uma ausência real.

Patch: `mobilidade-seguranca-autoridade-onda-despertador-0218.patch`

## Provas
- Verde pós-correção na worktree da lane: **5 arquivos, 9/9 testes**.
- Apply-check (SSOT): patch aplica limpo na base `aa61167` a partir da raiz, arquivo byte a byte idêntico, rodada alvo verde na árvore aplicada (**9/9**).
- Sem `tsc` de projeto, sem build, sem preview; TMPDIR local; worktrees removidas ao fechar.

## Ressalvas / próximos candidatos
- O par `handleEnsureAdminDriverProfile(` → `dispatchAction(` da mesma spec continua largo (abrange vários handlers com MFA) — não falhou, mas é candidato a aperto futuro pelo mesmo risco de mascaramento.
- Nada inventado; nenhum alvo já entregue repetido (disponibilidade, fare fail-closed, G143/G144, GIT-35/36 fora do escopo).

--agent mobilidade-seguranca --onda onda-despertador-0218
