# Mobilidade — Varredura Restante / Inventário (onda despertador 16/12/2026)

- Lane: varredura restante/inventário · Onda: onda-despertador-0218 · Base: main `aa61167` (clone `acheguese-remoto`)
- Método: worktree própria em `~/workspace` sobre árvore limpa, `node_modules` por symlink de worktree íntegro (`acheguese-mob-passageiro-wt`; `mob2-wt` evitado por incompleto), TMPDIR local no worktree, `--pool=forks`, timeout 280s, só os 5 arquivos alvo. Sem commit/push, zero PC. Módulo mobility segue `paused`.

## Resultado: auditoria verde — sem patch

Rodada alvo em árvore limpa: **5 arquivos, 14/14 testes verdes**. Nenhuma falha, nenhum defeito de produto, nenhuma spec defasada nestas 5. Patch: nenhum (nada a corrigir).

| Spec | Testes |
|---|---|
| AdminCompleteDriverDirectoryRetirementG114 | 2 ✓ |
| AdminDriverDirectoryAuthorityG106 | 5 ✓ |
| AdminMobilityRecordCountsG105 | 2 ✓ |
| AdminSuspendedDriverMetricsG116 | 3 ✓ |
| DriverReaderConsolidationG107 | 2 ✓ |

## Inventário (111 specs em `src/modules/mobility/__tests__/`)

Cruzamento: nome da spec citado nos relatórios desta onda (`mobilidade-*-relatorio.md` + `integracao-git-3*-relatorio.md` de 16/12, excluídos os `onda-pc` de 13/12) + esta rodada.

- **Varridas: 67** (62 pelas lanes anteriores + 5 desta)
- **Restantes: 44** — 7 com lanes em voo agora (não tocar) e **37 livres** para as próximas lanes

### Varridas (67)

ActiveRideOpenProjectionG140, AdminAnalyticsFareFailClosed, AdminCompleteDriverDirectoryRetirementG114 ★, AdminDriverDetailAuthorityG85, AdminDriverDirectoryAuthorityG106 ★, AdminDriverLifecycleMetricsAuthorityG97, AdminMobilityAnalyticsAuthorityG103, AdminMobilityAnalyticsWindowG109, AdminMobilityRecordCountsG105 ★, AdminOpenRideLifecycleAuthorityG99, AdminRealtimeDriverSeparationG112, AdminRealtimeMobilityAuthorityG100, AdminRealtimeResponseTimeG108, AdminRevenueFailClosedOnda17, AdminRideStatsLifecycleG98, AdminSuspendedDriverMetricsG116 ★, BoardingPointReadOwnershipG144, BoardingPointRecurrenceSemanticsG143, CanonicalRideReadProjectionG138, DeliveryLifecycleG124, DriverActivityReadOwnershipG145, DriverAvailabilityCanonicalCoverageG92, DriverAvailabilityOwnershipG151, DriverDashboardLifecycleStatsG127, DriverPlanSchemaRetirementG95, DriverProfileCanonicalSourcesG91, DriverReaderConsolidationG107 ★, DriverRegistrationAuthorityG86, DriverRegistrationMutationRetirementG142, DriverRideCardActionPolicyG126, DriverRuntimeIdentityBoundaryG90, DriverStatsSemanticsG88, FareDisplayFailClosed, FareDisplayFailClosedOnda14, FareOfferFailClosedOnda15, FareReadModelsFailClosedOnda16, GlobalRideScanRetirementG130, LegacySharedMobilityTypesG94, MobilidadeQueryPurityG142, MobilityAdminCancellationAuthority, MobilityAdminMfaAuthorityG84, MobilityAdminRedispatchAuthority, MobilityAtomicTransitionAuthority, MobilityAuditBrokerAuthority, MobilityAvailabilityAuthority, MobilityCanonicalOnboardingRoutes, MobilityCanonicalRideStatusWritesG62, MobilityDeliveryCommandAuthority, MobilityDeliveryCompletionAtomicG70, MobilityDeliveryPreacceptPrivacyG69, MobilityDeliveryVerificationFailClosedG69, MobilityDriverLocationAuthority, MobilityDriverPresenceSSOTG83, MobilityDriverPrivateReadModelsG73G74, MobilityEmergencyDeliveryAutonomousG80, MobilityEmergencyDeliveryIdempotencyG76, MobilityEmergencyDeliverySingleAuthorityG79, MobilityEmergencyDeliveryTerminalRaceG75, MobilityEmergencyProviderPayloadG78, MobilityEmergencyProviderWebhookG77, MobilityFailedDeliveryHandoffG81, MobilityFailedDeliveryRetryG82, MobilityLifecycleSingleAuthorityG64, MobilitySafetyLifecycleAuthorityG71, PassengerSearchSnapshotBoundaryG140, RuntimeRideReadProjectionG139, StaticRideReaderRetirementG137 (★ = desta lane; sufixo `.test.ts` omitido)

Ressalva do cruzamento: "varrida" = citada em relatório da onda; algumas citações são de auditoria/leitura (ex.: G137/G140 no relatório de corridas read-models), não necessariamente rodada executada naquela lane.

### Restantes com lane em voo (7 — NÃO rodar)

AdminAnalyticsDriverSeparationG113, AdminDriverMetricsTruthG93, AdminFraudRideReadModelG115, AdminMotoboyCountOwnershipG149, AdminMotoboyReadOwnershipG148, AdminRealtimeRideProjectionG110, AdminRealtimeRideSeparationG111

### Restantes livres (37 — próximas lanes, em ordem alfabética)

DriverRuntimeProjectionG87, MobilityDriverAuthority, MobilityDriverDiscoveryAuthority, MobilityDriverOfferAuthority, MobilityFailedDeliverySnapshotBoundaryG55, MobilityGastronomyDeliverySourceAuthority, MobilityLegacyRideStatusProvenanceG63, MobilityOperationalNotificationsSSOT, MobilityPassengerBoardingSecurity, MobilityPassengerViewPolicyG65, MobilityPreacceptLocationPrivacyG60, MobilityRideAcceptAuthority, MobilityRideRequestWriteAuthority, MobilityRideScopedTrackingPrivacyG68, MobilityRideTrackingMapG66, MotoboyRuntimePiiBoundaryG141, OrderDeliveryTrackingBoundaryG134, PassengerLifecycleHookG119, PassengerRealtimeIdentityBoundaryG123, PassengerSearchLifecycleG121, PassengerStatusTimelineG125, PassengerTrackingBoundaryG120, PublicRideSharePreAcceptPrivacyG122, RideChatProjectionG131, RideHistoryLifecycleG117, RideHistoryUnifiedLifecycleG118, RideLifecycleClassificationAuthorityG102, RideOperationalContextBoundaryG132, RideOperationalOrchestratorBoundaryG133, RideStateAuditReaderRetirementG141, RideStatusPresentationAuthorityG101, RideStatusSchemaCanonicalG96, SourceLinkedRidePricingBoundaryG136, StaticMobilityReaderRetirementG147, StaticRideLookupBoundaryG135, WeeklyEarningsReadModelG128, WorkerPlanCatalogAuthorityG129 (sufixo `.test.ts` omitido)

**Próxima rodada sugerida (5):** DriverRuntimeProjectionG87 → MobilityDriverAuthority → MobilityDriverDiscoveryAuthority → MobilityDriverOfferAuthority → MobilityFailedDeliverySnapshotBoundaryG55.

## Limpeza

Worktree da lane e symlink removidos ao fechar; nenhum processo deixado; nenhum vitest órfão.

--agent mobilidade-varredura --onda onda-despertador-0218
