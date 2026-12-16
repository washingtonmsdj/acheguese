# Lane MOBILIDADE / CORRIDAS-READ-MODELS — onda-despertador-0218 (relatório)

**Fechada SEM patch — auditoria provada apenas: a premissa "sem consumidor vivo" é falsa para `getActiveRide` e a remoção de `getRidesByPassenger` exige decisão (API pública canônica travada por specs). Conforme o brief, nada foi removido. Sem commit/push, zero PC, nenhum worktree criado (nenhuma alteração de código). Base auditada: main atual `aa61167`, grep escopado só em `src/` de `~/workspace/acheguese-remoto`.**

## Veredito por função

### 1. `getActiveRide` — TEM consumidor vivo (premissa das ondas 17/25 está desatualizada)

- Definição: `src/core/mobility/services/mobility.queries.ts:244` (`export async function getActiveRide(userProfileId)` — corrida aberta mais recente, passageiro OU motorista, `QUERYABLE_OPEN_RIDE_STATUSES`).
- **Consumidor vivo fora de testes:** `src/modules/mobility/hooks/useActiveRide.ts:4,17` importa direto de `mobility.queries` e chama `getActiveRide(activeProfile.id)` dentro do `queryFn` do React Query (após `profileService.getActiveProfile(user.id)`).
- O hook é API pública do módulo: exportado em `src/modules/mobility/index.ts:57` (`export { useActiveRide }`). Nenhuma página/componente interno importa o hook hoje (grep `useActiveRide` em `src/`: só definição + barrel) — mas remover a query quebraria o hook exportado.
- Superfícies secundárias vivas: re-export em `src/core/mobility/services/index.ts:9`, re-export em `MobilityService.ts:22` + `MobilityFacade.getActiveRide` (`MobilityService.ts:125`), e método canônico `RideService.getActiveRide` (`RideService.ts:19-20`, `rideService` exportado em `src/modules/mobility/index.ts:52`).
- **Spec que trava exatamente esse consumo:** `ActiveRideOpenProjectionG140.test.ts:14` exige `hook` contendo `"getActiveRide(activeProfile.id)"` e proibindo `getUserRides` no hook. Remover = vermelho nessa spec por desenho, não por acidente.

### 2. `getRidesByPassenger` — sem chamador direto vivo, MAS remoção exige decisão

- Definição: `mobility.queries.ts:182` (corridas por `passenger_profile_id`, ordenadas por `created_at desc`).
- Grep completo em `src/` (fora testes): **nenhum chamador direto** — nenhum hook/página/componente chama a query, nem `rideService.getRidesByPassenger(...)`, nem `MobilityFacade/MobilityService.getRidesByPassenger(...)` (grep por `.getRidesByPassenger(` e `.getActiveRide(`: zero ocorrências fora dos próprios wrappers).
- O caminho vivo de corridas do passageiro hoje é outro: `useMobilidade.ts:89` usa `getUserRides(user.id)` e `useRideHistory.ts` usa `getUserRideHistory(user.id)` — ou seja, a função é funcionalmente redundante/supersedida.
- **Por que não é remoção segura sem decisão:** ela é superfície pública canônica deliberada —
  - método canônico `RideService.getRidesByPassenger` (`RideService.ts:15-16`);
  - re-export em `MobilityService.ts:19` + `MobilityFacade.getRidesByPassenger = MobilityQueries.getRidesByPassenger` (`MobilityService.ts:122`);
  - specs que **afirmam a presença** dela como leitor canônico: `StaticRideReaderRetirementG137.test.ts:33,35`, `CanonicalRideReadProjectionG138.test.ts:49,53`, `RuntimeRideReadProjectionG139.test.ts:26` e `deliveryGuardProjection.spec.ts:89`. Aposentá-la significa reescrever 4 specs G137–G139 + a projeção do delivery-guard e encolher a API pública (`RideService`/`MobilityFacade`) — isso é decisão de integração/dono, não limpeza isolada de lane. (Assimetria a registrar na decisão: o barrel `services/index.ts` exporta `getActiveRide`, mas **não** exporta `getRidesByPassenger`.)

## Provas (grep escopado, só `src/`)

- `grep -rn -E 'getActiveRide|getRidesByPassenger' src/`: ocorrências não-teste listadas acima, arquivo a arquivo; ocorrências restantes são só testes (`__tests__`/`.spec.ts`).
- `grep -rn -E '\.getActiveRide\(|\.getRidesByPassenger\(' src/` fora de testes: **zero chamadores** via service/facade — o único chamador de produção é o hook `useActiveRide` chamando a query direta.
- `grep -rn 'rideService\.' src/` fora de testes: zero — o `rideService` exportado não tem chamador interno hoje.
- Leitura integral de: `useActiveRide.ts`, `RideService.ts`, `services/index.ts`, `MobilityService.ts:1-135`, `mobility.queries.ts:182-261`, `modules/mobility/index.ts`, `G137`, `G140`, `useRideHistory.ts`.
- Nomes parecidos que NÃO são estas funções (excluídos da conta): `getActiveRidesForMap` (admin), `getActiveRideByDriverProfile` (dispatch, consumidor vivo próprio em `RideDispatchService.ts:116`), `getActiveRides` (retirado, G130).

## Ressalvas honestas

- Nenhum vitest foi rodado nesta frente: no momento da auditoria havia 3 rodadas de vitest simultâneas de outras frentes na VM (teto da SSOT) e, como a conclusão é "não remover", nenhuma spec precisava rodar para sustentar a decisão — a prova é o grep + a leitura das specs que travam a superfície (elas afirmam presença; não foram executadas aqui).
- Nenhum defeito de produção provado (sem vermelho-antes, porque não houve correção — só auditoria, como o brief manda neste caso).
- Módulo `mobility` segue `paused`; nada foi ativado.

## Próximos candidatos

1. **Decisão (dono/integração):** aposentar `getRidesByPassenger` de forma coordenada — query + `RideService` + `MobilityFacade`/re-export + reescrita das specs G137/G138/G139 e `deliveryGuardProjection` — ou mantê-la como leitor canônico do passageiro e religar um consumidor (ex.: histórico do passageiro) a ela em vez de `getUserRides`.
2. **Decisão:** `useActiveRide` é API pública exportada sem nenhum consumidor interno — manter como API ou aposentar hook + `getActiveRide` juntos (nunca a query sozinha; G140 trava o par).
3. Itens 1 e 2 do relatório anterior seguem: forma de pagamento restrita a `PAYMENT_METHOD` e horário de saída no passado — decisões de produto.

--agent mobilidade-corridas --onda onda-despertador-0218
