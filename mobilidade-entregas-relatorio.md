# Mobilidade — Entregas/Motoboy: varredura das specs de entrega

- Lane: mobilidade-entregas · Onda: onda-despertador-0218 (16/12/2026 02:18 -03)
- Base: main atual `aa61167` do clone `~/workspace/acheguese-remoto`, em worktree própria (removida ao fechar). Sem commit/push, zero PC. Módulo mobility segue `paused`.
- Alvo (5 specs, rodada única `--pool=forks --maxWorkers=1`, timeout 280s): DeliveryLifecycleG124, MobilityDeliveryCommandAuthority, MobilityDeliveryCompletionAtomicG70, MobilityDeliveryPreacceptPrivacyG69, MobilityDeliveryVerificationFailClosedG69. Não repete o alvo do patch mobilidade-onda-pc-autoridade-disponibilidade.

## Vermelho-antes (árvore limpa)

3 arquivos falhando, 17/20 testes verdes. DeliveryLifecycleG124 e MobilityDeliveryPreacceptPrivacyG69 verdes desde o início. Nenhum defeito de produto: as 3 falhas eram **specs defasadas** frente a evoluções intencionais já na main — cada asserção corrigida foi conferida contra a fonte atual:

1. **MobilityDeliveryCommandAuthority**
   - Esperava `type: "confirm_delivery"` em RideDeliveryOperationalActions; o desenho G70 exclui esse union type de propósito (comentário na fonte) e usa `command: "confirm_delivery"` no RPC atômico — a própria spec G70 afirma a ausência do union type. → asserção trocada para `command: "confirm_delivery"`.
   - Esperava a frase antiga "Admin authority is required to resolve failed deliveries" e `if (!auth.isProjectAdmin)` após o handler no broker; hoje o handler chama `requireAdminMfa(..., "updateFailedDeliveryResolution")`, que checa `isProjectAdmin` ("Project admin authority is required") **e** impõe MFA — autoridade reforçada, não removida. → asserções atualizadas para esse contrato.
   - Esperava `toState === "pickup_confirmed"/"delivered"/"failed_delivery"` no broker; hoje esses estados estão numa lista de estados reservados de `requireRideTransitionActor` ("Transition is reserved for dispatch or a dedicated command"), fora da transição genérica. → asserção trocada para o bloco da lista reservada + a mensagem.
2. **MobilityDeliveryCompletionAtomicG70** — esperava textos da UI sem acento ("PIN operacional de 4 digitos", "Referencia...", "nao substitui..."); a UI foi corrigida para PT-BR acentuado ("dígitos", "Referência", "não substitui o" — frase quebrada em duas linhas no JSX, por isso a asserção usa o trecho presente numa linha). Também esperava `proof,\n        pin,` com indentação fixa nos dois hooks; o hook do motoboy usa outra indentação. → textos acentuados e regex `/proof,\s+pin,/`.
3. **MobilityDeliveryVerificationFailClosedG69** — esperava `RIDE_STATE.DELIVERED` no `confirmDeliveryOperation`; no fluxo atômico G70 o cliente vai de `IN_DELIVERY` direto a `COMPLETED` e o `delivered` é gravado dentro do mesmo comando de banco (provado pelas asserções de migration da spec G70, verdes). → asserção trocada para `RIDE_STATE.IN_DELIVERY`, mantidos `getVerificationStatusResult`, `verifyPIN`, sem fallback e `RIDE_STATE.COMPLETED` (núcleo fail-closed intacto).

## Correção

Patch mínimo só nas 3 specs (nenhum arquivo de produto tocado): `mobilidade-entregas.patch` em `~/workspace/acheguese-remoto/`.

## Provas

- Verde pós-patch: **5 arquivos, 20/20 testes** na worktree.
- Apply-check (SSOT): patch aplicado do zero sobre a árvore limpa `aa61167` (`git apply --check` OK) e a rodada repetida na árvore aplicada: **20/20 verdes** de novo.
- Incidente de ambiente (não é defeito): uma rodada intermediária falhou com `ENOSPC` porque a worktree inicial estava em `/tmp` (tmpfs de 512 MB a 100%); a worktree foi refeita em disco (`~/workspace`), com TMPDIR local, e as rodadas seguintes foram limpas. Sem `tsc` de projeto, sem build, sem preview; no máx. 1 vitest desta lane por vez.

## Próximos candidatos / ressalvas

- Specs de texto-fonte (toContain sobre arquivos) quebram em bloco quando o produto evolui; as demais specs G69–G82 de entrega não estavam no alvo e podem ter defasagens do mesmo tipo — candidata natural à próxima varredura da lane.
- Nada inventado; nenhuma ativação de módulo; integração/commit seguem com o coordenador.
