# Lane MOBILIDADE — onda-pc (relatório)

**Fechada — reconciliado o `MobilityAvailabilityAuthority.test.ts` com o broker vigente: a trava cobrava uma mensagem de erro que o broker não tem; agora trava o portão real (`requireAdminMfa`). Sem commit/push. PC consultado só com `agent_status` (fila saturada: 6/6 executando + 17 na fila → nenhum job novo de PC, conforme o brief; trabalho local leve escopado).**

## Escolha do alvo

Candidatos da onda 49 (corridas) conferidos: (2) forma de pagamento restrita ao conjunto `PAYMENT_METHOD` e (3) horário de saída no passado são **decisões de produto** registradas como tal nas ondas 47/49 (broker/RPC aceitam texto livre ≤80; fluxos de empresa/gastronomia podem usar outros rótulos) — fechar sem decisão do dono seria inventar regra. Sobrou o candidato (4), acionável sem decisão de produto: a reconciliação deste teste, pendente desde a onda 24 do motoboy e citada de novo na 49. O alvo do patch `qualidade-mobility-pricing-test` não foi repetido.

## Defeito (causa raiz, provado)

- O teste afirmava `expect(broker).toContain('"Admin authority is required to reconcile stale drivers"')` — essa string **não existe** no broker `mobility-rpc` (nem na base nem na main atual `32bb92e`, provado por grep: só ocorre no próprio teste).
- O portão real da ação `reconcileStaleDriverAvailability` é `requireAdminMfa(supabaseAdmin, auth, "reconcileStaleDriverAvailability")`, que lança `"Project admin authority is required"` para não-admin e exige MFA de admin. O teste cobrava um contrato fantasma e falhava 1/1, deixando a superfície de disponibilidade sem trava verde (as ondas 24/49 registravam a falha como "pré-existente, da integração").

## Correção (1 arquivo, só o teste; nenhum arquivo de produção)

`src/modules/mobility/__tests__/MobilityAvailabilityAuthority.test.ts`: a expectativa fantasma foi substituída por duas que travam o contrato vigente — a chamada exata `await requireAdminMfa(..., "reconcileStaleDriverAvailability")` no handler e a string real `"Project admin authority is required"` do juiz. A intenção original do teste (reconciliação de stale exige autoridade de admin) fica preservada e mais forte: agora também trava o MFA.

## Provas

- **Vermelho-antes:** spec na árvore limpa = **1 failed**, falhando exatamente na linha 43 (a string fantasma).
- **Verde-depois:** spec **1/1**; regressão vizinha na mesma rodada (`--pool=forks`, só arquivos alvo): `MobilityDriverLocationAuthority` **2/2** + `MobilityDriverPresenceSSOTG83` **10/10** = **13/13**.
- **A trava morde:** mutação temporária da operação no broker (`reconcileStaleDriverAvailability` → `...X`) derruba a spec (1 failed); broker restaurado byte a byte (`git checkout`, status limpo).
- **Apply-check OK:** patch aplicado em worktree limpo da main `32bb92e` (da raiz), arquivo **byte a byte idêntico** e spec **1/1** na árvore aplicada.
- Regras de VM limpa cumpridas: vitest só nos arquivos alvo com timeout 280s, `--pool=forks`, TMPDIR local do worktree, sem tsc de projeto, sem build, sem preview; worktrees e symlinks removidos ao fechar.

## Entregas

- Patch: `mobilidade-onda-pc-autoridade-disponibilidade.patch` (1.049 B, 1 arquivo — delta sobre a main `32bb92e`)
- Relatório: este arquivo.

## Próximos candidatos (decisões do dono/integração, sem toque)

1. Forma de pagamento da criação restrita ao conjunto `PAYMENT_METHOD` — decisão de produto (onda 47/49).
2. Horário de saída no passado — nenhuma camada julga; decidir se vira regra (onda 47/49).
3. G143 × painel (integração) e `getActiveRide`/`getRidesByPassenger` sem consumidor vivo (entregas, onda 17/25).
4. Módulo `mobility` segue `paused`; preço/política comercial segue decisão do dono.

--agent mobilidade --onda onda-pc
