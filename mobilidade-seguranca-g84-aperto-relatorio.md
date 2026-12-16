# Mobilidade — Segurança G84, aperto de corte — onda despertador 02:18 (16/12/2026)

Lane: `mobilidade-seguranca` · Base: main `aa61167` + patch `mobilidade-seguranca-autoridade-onda-despertador-0218.patch` aplicado na worktree própria. Sem commit/push, zero PC. Módulo mobility segue `paused`.

## Alvo (ressalva da onda anterior)
Na spec `MobilityAdminMfaAuthorityG84`, o par `handleEnsureAdminDriverProfile(` → `dispatchAction(` era largo demais: abrangia vários handlers com MFA e podia mascarar ausência real de `requireAdminMfa` no handler alvo.

## Aperto (1 linha nesta onda; patch cumulativo da lane = 2 linhas)
Ordem atual no broker (`supabase/functions/mobility-rpc/index.ts`): `handleEnsureAdminDriverProfile` na linha 725, próxima função real `handleAcceptRide` na linha 741. Marcador de fim trocado de `dispatchAction(` para `async function handleAcceptRide(` — o corte passa a ser exatamente o corpo do handler (725–740).

## Produto: sem defeito
O handler real está correto: `await requireAdminMfa(supabaseAdmin, auth, "ensureAdminDriverProfile")` é a primeira instrução (linha 729). Nenhuma correção de produto necessária.

## Prova de que a trava morde (mutação)
- Mutação temporária removendo a linha do `requireAdminMfa` do handler alvo, com o corte NOVO: spec **cai** (1 failed / 4 passed, `expected ''… to contain 'await requireAdminMfa('` no teste de comandos admin puros).
- Mesma mutação, com o corte ANTIGO (`dispatchAction(`): spec **passa 5/5** — mascaramento provado, era exatamente o risco registrado.
- Broker e spec restaurados byte a byte após a mutação (broker `cmp` idêntico ao da main; `git diff` do broker = 0).

## Provas
- Verde pós-aperto: spec alvo + regressão vizinha de autoridade (`MobilityAdminCancellationAuthority`, `MobilityAdminRedispatchAuthority`, `MobilityAtomicTransitionAuthority`, `MobilityAuditBrokerAuthority`) = **5 arquivos, 9/9 testes**, `--pool=forks`, TMPDIR local.
- Apply-check (SSOT): patch cumulativo aplica limpo na base `aa61167` a partir da raiz, arquivo byte a byte idêntico, spec verde na árvore aplicada (**5/5**).
- Sem `tsc` de projeto, sem build, sem preview; worktrees e symlinks removidos ao fechar.

Patch: `mobilidade-seguranca-g84-aperto-onda-despertador-0218.patch` (cumulativo da lane: inclui a correção do par `handleUpdateFailedDeliveryResolution` da onda anterior + este aperto).

## Ressalvas / próximos candidatos
- Os demais pares da mesma spec já são justos (próxima função real); nenhum outro par largo restou nela.
- Nada inventado; nenhum alvo já entregue repetido.

--agent mobilidade-seguranca --onda onda-despertador-0218
