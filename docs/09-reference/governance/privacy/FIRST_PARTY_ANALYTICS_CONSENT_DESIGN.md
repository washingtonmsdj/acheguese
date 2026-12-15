# Consentimento de analytics first-party — desenho (gate desligado)

Estado: **desenho pronto, gate desligado**
(`FIRST_PARTY_ANALYTICS_CONSENT_GATE_ENABLED = false` em
`src/core/privacy/firstPartyAnalyticsConsent.ts`). Nada muda em produção
com este patch: desligado, o gate nem lê o consentimento.

## O gap

O toggle "Analytics e métricas" do banner controla hoje apenas terceiros
e telemetria opcional:

- Vercel Analytics (`ConsentAwareVercelAnalytics`, só monta com opt-in);
- traces/replay do Sentry e web vitals (`main.tsx` sincroniza pelo mesmo
  `hasGrantedLocalConsent("analytics")`; erro do Sentry é independente).

Os emissores first-party emitem sem esse gate, inclusive para quem
rejeitou ou ainda não escolheu:

| Emissor | Destino | Identificadores |
|---|---|---|
| `AnalyticsService.trackEvent` | RPC `track_analytics_event` | `user_id`, `session_id` persistente em `localStorage` (`analytics_session_id`), metadata livre |
| `WorkOpportunityTelemetryService` | delega para `AnalyticsService.trackEvent` | `actorUserId`, `actorProfileId`, `session_id`, metadata |
| `EducationTrackingService.trackEvent` | insert em `education_analytics_events` | `session_id` (`education_session_id`), `lead_id`, metadata, `source_page` |
| `PublicViewTrackingService.track` | Edge `track-public-view` → contador | nenhum no payload (só `entityType`/`entityId`); IP/UA só no rate-limit/auditoria de falha da Edge |

Fora do escopo: `src/shared/utils/monitoring/analytics.ts` é só memória
da aba (sem rede) e leituras de métricas/dashboards nunca são gateadas.

## Categorias do desenho

- **`identified_event`** — evento com usuário/sessão/lead/metadata
  comportamental. É o que o gate suprime quando ligado: sem opt-in
  explícito "analytics", o evento não sai, nenhum `session_id` é
  mintado/devolvido e o chamador recebe
  `analytics_consent_not_granted` (supressão, não erro; sem
  `logger.error`, mesmo contrato do disjuntor de analytics).
- **`aggregate_counter`** — contador agregado sem payload de usuário
  (views públicas de negócio/profissional/vaga). **Não** é suprimido por
  este gate. Incluí-lo é decisão separada (ver opções).

## Opções para o dono (com recomendação)

1. **Recomendada — ligar o gate só para `identified_event`.** O banner já
   promete "Analytics e métricas" como escolha do usuário; rejeitar e
   mesmo assim gerar evento com `user_id`/`session_id` contradiz a
   promessa. O contador agregado continua (métrica de vitrine sem
   identificar ninguém), documentado na política de privacidade.
   Custo honesto: métricas de negócio/educação passam a contar só quem
   aceitou — `unique_views`, conversão e funis caem e mudam de base;
   lojistas precisam saber que o número vira "visitantes que consentiram".
2. **Legítimo interesse para tudo, sem gate.** Exige avaliação de
   legítimo interesse (LIA) registrada, transparência específica na
   política (quais eventos, quais identificadores, retenção) e canal de
   oposição efetivo. Sem isso, é só o estado atual com outro nome — e o
   toggle do banner continua prometendo o que não entrega. Se for o
   caminho, o toggle deve ser renomeado para deixar claro que cobre só
   terceiros/telemetria opcional.
3. **Gate total, incluindo `aggregate_counter`.** Máxima coerência com o
   toggle, mas mata contadores públicos de vitrine para quem rejeitou e
   mistura métrica anônima com rastreamento identificado. Só se a
   orientação jurídica for essa.

A base legal (consentimento × legítimo interesse) é decisão do
dono/LGPD na issue **#68**; este desenho não a toma. Ele só garante que,
decidido ligar, é uma constante — não uma caçada a emissores.

## Checklist para ligar (opção 1 ou 3)

1. Decisão registrada no #68 (base legal, categorias, retenção).
2. Política de privacidade atualizada: eventos first-party, categorias,
   identificadores, contador agregado e o que a rejeição desliga.
3. Texto do banner/preferências conferido contra o comportamento real
   ("Analytics e métricas" passa a incluir o first-party identificado).
4. Virar `FIRST_PARTY_ANALYTICS_CONSENT_GATE_ENABLED` para `true` num PR
   próprio, com os checks canônicos verdes no head final — o guard
   `tests/architecture/first-party-analytics-consent-gate.test.ts`
   reprova a virada silenciosa e força atualizar este documento junto.
5. Limpar identificadores já mintados na revogação
   (`analytics_session_id`, `education_session_id`): com o gate ligado
   eles param de ser enviados/devolvidos, mas continuam no navegador até
   serem removidos — ligar a limpeza no salvamento de preferências.
6. Avisar lojistas/educação da mudança de base das métricas e marcar a
   data de corte nos dashboards (série antes/depois não é comparável).
7. Retenção/purge dos eventos já coletados segue o fluxo do #68; o gate
   só para a coleta futura, não apaga histórico.

## Limites honestos

- **Gate de cliente não é autoridade.** `track_analytics_event` e o
  insert de educação são chamáveis direto via PostgREST por quem tem a
  anon key; o gate impede o app de emitir, não um cliente malicioso de
  forjar evento. Se a exigência for prova de consentimento no servidor,
  é desenho próprio (o visitante anônimo não tem onde provar opt-in sem
  criar outro identificador).
- Consentimento lido é o cache local (`lgpd-consent`), igual ao
  Vercel/Sentry: usuário logado com opt-in só no backend e cache limpo
  fica suprimido até o banner recarregar as preferências — fail-closed
  deliberado.
- Eventos emitidos antes da escolha do banner passam a ser suprimidos
  com o gate ligado (mesma semântica do Vercel Analytics hoje).
