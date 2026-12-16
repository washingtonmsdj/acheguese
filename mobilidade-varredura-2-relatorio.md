# Mobilidade — Varredura 2 (onda despertador 16/12/2026)

- Lane: mobilidade-varredura 2 · Onda: onda-despertador-0218 · Base: main `aa61167` (clone `acheguese-remoto`)
- Método: worktree própria em `~/workspace` (`acheguese-mob-varredura2-wt`) sobre árvore limpa, `node_modules` por symlink de worktree íntegro (`acheguese-mob-passageiro-wt` → `acheguese-a11y-wt-pc`), TMPDIR local no worktree, `--pool=forks`, timeout 280s, só os 5 arquivos alvo. Sem commit/push, zero PC. Módulo mobility segue `paused`.

## Resultado: auditoria verde — sem patch

Rodada alvo em árvore limpa: **5 arquivos, 13/13 testes verdes**. Nenhuma falha, nenhum defeito de produto, nenhuma spec defasada nestas 5. Patch: nenhum (nada a corrigir).

| Spec | Testes |
|---|---|
| MobilityDriverDiscoveryAuthority | 1 ✓ |
| MobilityDriverOfferAuthority | 1 ✓ |
| MobilityFailedDeliverySnapshotBoundaryG55 | 4 ✓ |
| MobilityGastronomyDeliverySourceAuthority | 1 ✓ |
| MobilityLegacyRideStatusProvenanceG63 | 6 ✓ |

Escopo respeitado: não tocadas as specs das lanes em voo — runtime do motorista (DriverRuntimeProjectionG87 segue livre mas reservado à lane de runtime), admin motoboy (G115/G149/G148/G93/G113), admin queries e GIT-38 (integração). MobilityDriverAuthority também não entrou nesta rodada (fora da lista explícita da rodada); segue livre.

## Inventário atualizado (111 specs em `src/modules/mobility/__tests__/`)

- **Varridas: 72** (67 do inventário anterior + 5 desta)
- **Restantes: 39** — 7 com lanes em voo (não tocar) e **32 livres**

### Restantes livres (32 — próximas lanes, em ordem alfabética)

DriverRuntimeProjectionG87 (reservado à lane de runtime), MobilityDriverAuthority, MobilityOperationalNotificationsSSOT, MobilityPassengerBoardingSecurity, MobilityPassengerViewPolicyG65, MobilityPreacceptLocationPrivacyG60, MobilityRideAcceptAuthority, MobilityRideRequestWriteAuthority, MobilityRideScopedTrackingPrivacyG68, MobilityRideTrackingMapG66, MotoboyRuntimePiiBoundaryG141, OrderDeliveryTrackingBoundaryG134, PassengerLifecycleHookG119, PassengerRealtimeIdentityBoundaryG123, PassengerSearchLifecycleG121, PassengerStatusTimelineG125, PassengerTrackingBoundaryG120, PublicRideSharePreAcceptPrivacyG122, RideChatProjectionG131, RideHistoryLifecycleG117, RideHistoryUnifiedLifecycleG118, RideLifecycleClassificationAuthorityG102, RideOperationalContextBoundaryG132, RideOperationalOrchestratorBoundaryG133, RideStateAuditReaderRetirementG141, RideStatusPresentationAuthorityG101, RideStatusSchemaCanonicalG96, SourceLinkedRidePricingBoundaryG136, StaticMobilityReaderRetirementG147, StaticRideLookupBoundaryG135, WeeklyEarningsReadModelG128, WorkerPlanCatalogAuthorityG129 (sufixo `.test.ts` omitido)

**Próxima rodada sugerida (5):** MobilityDriverAuthority → MobilityOperationalNotificationsSSOT → MobilityPassengerBoardingSecurity → MobilityPassengerViewPolicyG65 → MobilityPreacceptLocationPrivacyG60.

## Limpeza

Worktree da lane e symlink removidos ao fechar; nenhum processo deixado; nenhum vitest órfão.

--agent mobilidade-varredura --onda onda-despertador-0218
