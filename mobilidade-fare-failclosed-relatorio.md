# Lane MOBILIDADE / TARIFAS-FARE FAIL-CLOSED — onda-despertador-0218 (relatório)

**Fechada SEM patch — auditoria verde: as 6 specs alvo passam na main atual em árvore limpa. Nenhum defeito provado, nenhuma correção aplicada. Sem commit/push, zero PC.**

## Base e método

- SSOT lida antes: `~/workspace/acheguese-arquivo-finalizacao-2026-12-13/raiz/SSOT-REGRAS-ACHEGUESE.md` (arquivo citado no brief em `acheguese-remoto/` não existe mais lá; usada a cópia arquivada de finalização 13/12).
- Base: main atual `aa61167` do clone `~/workspace/acheguese-remoto`, worktree própria `~/workspace/wt-mobility-fare` (detached HEAD, árvore limpa), `node_modules` via symlink para o compartilhado das lanes, `TMPDIR` local do worktree. Worktree removida ao fechar.
- Alvos NÃO repetidos (conforme brief): `MobilityAvailabilityAuthority`, pricing-test do patch `acheguese-qualidade-mobility-pricing-test`, formatters G64.
- Comando único, `--pool=forks`, timeout 280s, respeitado o teto de vitest da VM (0–1 rodada simultânea de outra lane no momento da execução):
  `npx vitest run --pool=forks` com os 6 arquivos alvo de `src/modules/mobility/__tests__/`.

## Resultado por spec (6 arquivos, 21 testes — todos verdes)

| Spec | Testes | Cobertura verificada |
|---|---|---|
| `FareDisplayFailClosed.test.ts` (onda 13) | 3 ✓ | `RideHistoryUnified`, `DriverRidesList` e `ActiveRideWidget` exibem/somam só via SSOT `fareMoney` (`parseFareMoney`/`sumFareAmounts`), sem `final_price` cru |
| `FareDisplayFailClosedOnda14.test.ts` | 4 ✓ | Histórico/chat/diálogo, cards do passageiro/perfil, layouts do motorista, `MotoboyPage`, admin e hooks resolvem `final -> actual -> suggested` pelo SSOT |
| `FareOfferFailClosedOnda15.test.ts` | 4 ✓ | `MobilityOfferService` (3 ofertas), handoff/`DriverOfferCard` ("Sem valor"), `BuscandoMotoristaPage` e read services admin normalizam `suggestedPrice`/fare na fronteira; tipo `suggestedPrice: number \| null` |
| `FareReadModelsFailClosedOnda16.test.ts` | 3 ✓ | `mobility.ride-read-queries`, `OrderDeliveryLinkReadService` (3 leituras) e `OrderService` (sem validador próprio `validRidePrice`) normalizam pelo SSOT |
| `AdminRevenueFailClosedOnda17.test.ts` | 3 ✓ | `AdminService` soma receita via `parseFareMoney(order.order_total)`, `AdminSubscriptionsService` só soma centavos inteiros ≥ 0 (`validAmountCents`), `AdminGastronomyService` valida `base_price` |
| `AdminAnalyticsFareFailClosed.test.ts` (onda 12) | 4 ✓ | `useAdminMobilityAnalytics`, `AdminMobilityService`, `getRideStats` (busca `actual_fare`) e `admin.queries` somam/resolvem pelo SSOT, sem `getNumeric` cru em fare |

- Duração da rodada: 11,63s; 6/6 arquivos e 21/21 testes aprovados, exit 0.
- Como tudo verde em árvore limpa, não houve vermelho-antes a provar nem patch a gerar — entrega é só este relatório de auditoria, conforme o brief.

## Ressalvas honestas

- As 6 specs são asserções estáticas sobre o código-fonte (presença de `parseFareMoney`/`sumFareAmounts`/`resolveFareAmount` e ausência dos padrões crus proibidos), não testes comportamentais com valores corrompidos em runtime. A auditoria prova que a fronteira fail-closed está presente no código na forma travada pelas ondas 12–17; não prova comportamento dinâmico além disso.
- Nenhum `tsc`/build rodado na VM (regra da SSOT — pesado é no CI). Nenhum Vite/preview aberto.
- Módulo `mobility` segue `paused`; nada foi ativado. Nenhuma regra de preço/política comercial foi criada ou alterada — isso é decisão do dono.

## Próximos candidatos

1. Spec comportamental (runtime) do SSOT `fareMoney` com valores negativos/NaN/>2 casas nas fronteiras de oferta e read models, se a integração quiser prova além da estática.
2. Varredura equivalente nas superfícies de fare fora do escopo destas 6 specs (ex.: entregas/gastronomia) apenas se surgirem consumidores novos — sem repetir os alvos já entregues citados no brief.

--agent mobilidade-fare --onda onda-despertador-0218
