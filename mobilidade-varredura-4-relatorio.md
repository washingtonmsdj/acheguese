# Mobilidade — Varredura 4 / Cauda do Inventário (onda despertador 16/12/2026)

- Lane: mobilidade-varredura 4 (extremo reverso) · Onda: onda-despertador-0218 · Base: main `e6b30f6` (clone `acheguese-remoto`)
- Método: worktree própria em `~/workspace` sobre árvore limpa, `node_modules` por symlink de worktree íntegro (`acheguese-a11y-wt-pc`, conferido antes), TMPDIR local no worktree, `--pool=forks`, timeout 280s, só os arquivos alvo. Sem commit/push, zero PC. Módulo mobility segue `paused`.
- Anti-colisão: esta lane pegou as 5 livres em ordem alfabética REVERSA (cauda), sem tocar nas lanes em voo (varredura 3 pela cabeça, runtime G87/G89/G96, admin motoboy G115/G149/G148/G93/G113, GIT-40).

## Resultado: 2 specs defasadas corrigidas — patch mínimo só nas specs, produto intacto

Rodada inicial em árvore limpa: **13/15 testes verdes, 2 falhas** (confirmadas em 2ª rodada idêntica = vermelho-antes). Após o patch: **15/15 verdes** nas 5 alvo + regressão G138/G139 **7/7**; apply-check em árvore limpa separada: patch aplica limpo e as 2 specs corrigidas verdes na árvore aplicada (6/6).

| Spec | Testes | Resultado |
|---|---|---|
| WorkerPlanCatalogAuthorityG129 | 4 ✓ | verde de cara |
| WeeklyEarningsReadModelG128 | 3 ✓ | verde de cara |
| StaticMobilityReaderRetirementG147 | 2 ✓ | verde de cara |
| StaticRideLookupBoundaryG135 | 3 ✓ | 1 falha → corrigida (spec defasada) |
| SourceLinkedRidePricingBoundaryG136 | 3 ✓ | 1 falha → corrigida (spec defasada) |

### Falha 1 — G135 "keeps the UI runtime reader separate" (spec defasada)

A spec esperava `async getRideById(rideId: string)` + `toRideRequestContract` dentro de `MobilityRuntimeService.ts`. A fonte atual provou a migração canônica: o leitor UI mora em `mobility.queries.ts` (`export async function getRideById(` com `toRideRequestReadModel`), e a spec já varrida e verde **G139 afirma o oposto** (`runtime` NÃO contém `async getRideById(`) — G135 e G139 se contradiziam; vale a fonte + G138/G139. Correção mínima na spec: o teste agora lê `mobility.queries.ts`, espera o leitor lá com `toRideRequestReadModel` e espera o runtime SEM `getRideById` (a separação que o título promete).

### Falha 2 — G136 "keeps gastronomy enrichment on the bounded delivery-link pricing authority" (spec defasada)

A spec esperava os literais `ride.final_price` / `ride.suggested_price` no `OrderService.ts`. A fonte usa a autoridade certa (`OrderDeliveryLinkReadService.getLatestPricingByOrderId(order.id)`, sem `MobilityService.getLatestRideBySource(` nem `getLatestByOrderId(`), mas lê os campos com encadeamento opcional null-safe: `parseFareMoney(ride?.final_price)` / `ride?.suggested_price` — o literal antigo não existe mais. Correção mínima na spec: expectativas ajustadas para `ride?.final_price` / `ride?.suggested_price`, preservando a intenção (enriquecimento só com os campos de preço da autoridade bounded).

Nenhum defeito de produto nestas 5: o produto já estava conforme as specs canônicas mais novas.

## Patch

`mobilidade-varredura-4.patch` — 2 arquivos, +8/−4, só as 2 specs acima. Produto intocado.

## Inventário atualizado (111 specs em `src/modules/mobility/__tests__/`)

- **Varridas: 77** (72 até a varredura 2 + 5 desta)
- **Restantes: 34** — 7 com lanes em voo anteriores (não tocar) e **27 livres no papel**, dos quais a varredura 3 (em voo, cabeça da lista) e a lane runtime (G87/G96) estão com parte; livres desimpedidas ≈ 20

### Restantes livres (27 — próximas lanes, em ordem alfabética)

DriverRuntimeProjectionG87 (reservado à lane runtime), MobilityDriverAuthority, MobilityOperationalNotificationsSSOT, MobilityPassengerBoardingSecurity, MobilityPassengerViewPolicyG65, MobilityPreacceptLocationPrivacyG60, MobilityRideAcceptAuthority, MobilityRideRequestWriteAuthority, MobilityRideScopedTrackingPrivacyG68, MobilityRideTrackingMapG66, MotoboyRuntimePiiBoundaryG141, OrderDeliveryTrackingBoundaryG134, PassengerLifecycleHookG119, PassengerRealtimeIdentityBoundaryG123, PassengerSearchLifecycleG121, PassengerStatusTimelineG125, PassengerTrackingBoundaryG120, PublicRideSharePreAcceptPrivacyG122, RideChatProjectionG131, RideHistoryLifecycleG117, RideHistoryUnifiedLifecycleG118, RideLifecycleClassificationAuthorityG102, RideOperationalContextBoundaryG132, RideOperationalOrchestratorBoundaryG133, RideStateAuditReaderRetirementG141, RideStatusPresentationAuthorityG101, RideStatusSchemaCanonicalG96 (reservado à lane runtime) (sufixo `.test.ts` omitido)

**Próxima rodada sugerida pela cauda (5):** RideStatusPresentationAuthorityG101 → RideStateAuditReaderRetirementG141 → RideOperationalOrchestratorBoundaryG133 → RideOperationalContextBoundaryG132 → RideLifecycleClassificationAuthorityG102 (coordenar com a varredura 3, que avança pela cabeça).

## Limpeza

Worktrees da lane (principal e de apply-check) e symlinks removidos ao fechar; nenhum processo deixado; nenhum vitest órfão.

--agent mobilidade-varredura --onda onda-despertador-0218
