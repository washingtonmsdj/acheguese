# Eventos — certificação offline do fluxo público (T3, #50)

Base: `main` de 2026-12-14. Aceite **offline** apenas; aceite live
depende da #660 (linhagem de migrações) e de leitura estável (#305).

## Mapa rota → página → serviço → tabela

| Superfície | Rota | Página | Fonte |
|---|---|---|---|
| Agenda do portal | `/agenda` | `NordesteAgenda.tsx` (`AgendaSection`) | `nordeste/agendaData.ts` — curadoria estática com data confirmada; item vencido sai sozinho (`upcomingAgenda`) |
| Lista/detalhe do módulo | `/eventos`, `/eventos/:slug` | `EventsListPage`, `EventDetailPage` | `core/community-events` (`EventReadService`/`EventRuntimeService`) → tabelas de eventos/participantes |
| Inscrição/check-in | detalhe | `EventCTA`, `EventCheckin` | RPCs `joinEvent`/`leaveEvent`/`checkInEvent` via `EventMutationService`; QR validado por `checkinQr.ts` |
| Organizador | painel do organizador | `EventsOrganizerDashboard` | `getEventsByOrganizerProfile(activeProfile.id)` — só eventos do próprio perfil; check-in por código via `checkInEventByCode` |

Nome/rota: a superfície chama-se `events` e a rota do portal é
`/agenda` (declarado em `generateSitemap.ts`: `events -> /agenda`,
condicionado a `isSurfaceEnabled("events")`). Não é divergência.

## Estados

- Status persistidos: `rascunho`, `publicado`, `em_andamento`,
  `finalizado`, `cancelado`. **Não existe "suspenso"**: rascunho não
  publica e cancelado fecha inscrição, check-in e avaliação.
- Leitura pública só aceita status ativo (`isPublicActiveEventStatus`);
  status atrasado não reabre inscrição: publicado com fim no passado
  está encerrado pelo relógio (`eventLifecycle`/`eventDetailState`).
- Detalhe ativo: inscreve, faz check-in e cancela inscrição.
  Encerrado: só avaliação. Cancelado/data inválida: banner honesto,
  tudo fechado.

## Autorização do organizador

- O painel carrega somente `getEventsByOrganizerProfile` do perfil
  ativo; filtro/estatísticas/badge travados em
  `EventsOrganizerDashboard.model.spec.ts`.
- Check-in por QR exige payload válido (`eventCheckinQrSchema`),
  `eventId` conferindo com o evento selecionado e código do
  participante; QR de outro evento ou malformado é recusado.
- Participante só gera QR/faz check-in logado e inscrito
  (`isParticipating` antes de `getParticipantCheckinCode`/`checkInEvent`).

## Provas offline desta task

- `src/app/pages/nordeste/agendaData.spec.ts` — fronteira de data,
  vencido sai, agenda vazia sem inventar item, `daysUntil`.
- `src/modules/community-events/utils/eventsPublicFlow.spec.ts` —
  lista separa ativos/encerrados/cancelados, detalhe abre/fecha
  inscrição e check-in, QR válido, de outro evento e malformado.
- `src/modules/community-events/pages/EventsOrganizerDashboard.model.spec.ts`
  — filtro busca+status, estatísticas e badge de cada status.
- Já existiam: `eventLifecycle`, `eventDetailState`, `checkinQr`,
  `eventCalendar`, `eventAdapters`, `favoriteIds`, list/organizer-form
  models e o E2E `events-checkin-operational` (sem login não garante vaga).

## Não afirmado

- Aceite live (inscrição/check-in contra banco real, RLS
  positiva/negativa do organizador) só após #660/#305.
- A agenda do portal é curadoria estática, não leitura do módulo:
  evento criado no módulo não aparece em `/agenda` até a curadoria
  atualizar `agendaData.ts`. Unificar as fontes é decisão de produto,
  não desta certificação.
