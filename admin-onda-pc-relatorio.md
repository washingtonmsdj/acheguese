# Lane ADMIN/DADOS onda-pc — Analytics, Notificações e MobilityAdminQuery sem teto silencioso

**Fechada — defeitos reais corrigidos na raiz, spec nova 12/12 + spec da onda 14 restaurada 9/9 (estava 4 failed / 5 passed na main) + regressão 44/44 da lane e 40/40 das travas de mobilidade (39/40 na 1ª passagem, ajustado abaixo), apply-check confirmado fora de repo, sem commit/push na main. PC: `agent_status` checado antes (agente online, 6 executando + 4 na fila = 10, no limite) — trabalho leve feito em worktree local da VM, sem job novo de PC; a SSOT manda teste pesado/build só no CI remoto.**

## Achado principal: a integração final perdeu 2 hunks da onda 14

A spec `AdminMobilityAnalyticsExhaustiveOnda14.spec.ts` está na main, mas os hunks de produção dela para dois métodos **não entraram** na integração (commit `45ee7ed`): a spec rodava **vermelha na main (4 failed / 5 passed)** antes desta onda.

1. **`AdminMobilityAnalyticsReadService.listWindowRides(inicio)`** — voltou a ser consulta única com o filtro OR da janela, sem `.range()` e sem ordem: contagens, receita, taxas e gráfico diário da analytics sobre até 1.000 corridas arbitrárias.
2. **`MobilityAdminQueryService.getAllRideRatings()`** — consulta única sem range: a "avaliação média geral" era a média de até 1.000 avaliações arbitrárias.

Os outros dois hunks da onda 14 (`listMetricRows`/`listDirectory`) entraram — os testes deles já passavam.

## Superfícies irmãs nunca auditadas (mesma família, corrigidas na mesma onda)

3. **`AdminNotificationsService.getStats()`** (consumidor vivo: tela AdminNotifications + `admin.queries`) — único `.select(...)` sem range nem ordem: total, lidas/não lidas, excluídas, prioridades, últimas 24h/7d, usuários únicos e mapas por tipo/prioridade derivados de até 1.000 notificações.
4. **`MobilityAdminQueryService`** — `getCommunityPosts` (fila de moderação), `getPostFlags` (por post), `getDriversRaw` (diretório atrás de `AdminMobilityService.getDriversWithStats`), `getRideStats` (todos os contadores + `completed_value` do admin) e `getActiveRidesForMap` (snapshot operacional): consultas únicas sem `.range()`. E `getActiveDriversForMap` lia `can_do_delivery` dos online numa única consulta `.in(...)`: além de 1.000 online, o excedente aparecia no mapa com entrega **falsa**.

Auditados e limpos na mesma passagem: `AdminDriverLifecycleMetricsService` (já pagina desde a origem), `AdminDriverDetailReadService` (sujeito único), `AdminDriverPresenceReadService` (já esgota, ondas 16/21), `getNotifications`/`getEmailDeliveryAudit`/`getSettingsStats`/`getChannelStats`/`getTemplateStats` de Notificações (paginação declarada ou RPC agregada), `countOpenRideRequests` (count exato com `head`).

## Correção (3 arquivos de produção, sem migration)

Todas as leituras paginam com `.range()` em páginas de 1.000 até esgotar o conjunto filtrado, com ordem estável e desempate por `id`/`profile_id` — mesmo desenho das ondas 9–21 e dos hunks originais da onda 14. Erro em qualquer página preserva a postura de cada método (MobilityAdminQuery e analytics lançam; `getStats` cai no fallback zerado histórico) — nenhum número/lista parcial disfarçado de completo. Nenhuma assinatura ou consumidor muda. A projeção literal de `getRideStats` (`"status, final_price, actual_fare"`, trava `AdminAnalyticsFareFailClosed`) foi mantida — a ordem por `id` não exige selecionar a coluna.

## Provas

- **Vermelho-antes:** spec da onda 14 na main limpa = **4 failed / 5 passed**; spec nova contra os serviços pré-onda = **10 failed / 2 passed** (os verdes são os conjuntos vazios, verdade por construção).
- **Verde-depois:** spec nova `AdminNotificationsMobilityQueryExhaustiveOndaPc.spec.ts` **12/12** + onda 14 **9/9** (fake PostgREST multi-tabela com semântica real — filtros eq/in/is, ordens encadeadas numéricas/texto, range × teto padrão de 1.000, count com `head`).
- **Regressão:** ondas 19/20/21 + `AdminNotificationsService.spec` = **44/44**; travas G83/G97/G99/G107/G110/G114/G116 + fare fail-closed + `remainingBrokersSweep` = **40/40** (na 1ª passagem 39/40: a trava de texto-fonte do fare rejeitou a projeção com `id` — corrigido mantendo a projeção literal, ver acima).
- esbuild OK nos 3 arquivos de produção + spec; `git diff --check` limpo.
- **Apply-check OK:** fora de repo, o patch aplica limpo sobre a base `32bb92e` e reproduz os 4 arquivos byte a byte idênticos (md5 conferido um a um).
- Ambiente limpo ao fechar: symlink de `node_modules` desfeito, worktree e branch da lane removidos, scratch removido, nenhum processo órfão.

## Entregas

- Patch (4 arquivos — 3 produção + 1 spec nova, 32.272 B): [admin-onda-pc-notificacoes-mobilidade-analytics.patch](sandbox://workspace/acheguese-remoto/admin-onda-pc-notificacoes-mobilidade-analytics.patch) — aplicar sobre a main `32bb92e`
- Relatório: [admin-onda-pc-relatorio.md](sandbox://workspace/acheguese-remoto/admin-onda-pc-relatorio.md)
- Spec: `src/core/admin/services/__tests__/AdminNotificationsMobilityQueryExhaustiveOndaPc.spec.ts` (12 testes)

## Estado da lane / próximos candidatos

A família "número/lista derivada com teto silencioso" fecha também em Analytics (restauração), Notificações e MobilityAdminQuery (soma-se a contadores 1–5, atividade 6b, métricas/fila 7–8, interesse 9–10b, assinaturas 11, denúncias/termos 12, fila 13, analytics 14, realtime 15, presença/diretório 16, classificados 17, vagas 18, eventos/mensagens/papéis/usuário 19, negócios/comunidade/pontos 20, fraude/moderação/motoboy/mobilidade 21). **Alerta pra integração:** conferir se outras ondas antigas também perderam hunks de produção com a spec presente — a onda 14 perdeu 2 de 4 sem ninguém notar até esta auditoria; sugestão: rodar as specs `Exhaustive` da lane inteira na main integrada. Serviços ainda não auditados nesta ótica: `AdminProfileGovernance*` (superfície própria, arquivos grandes), `AdminCouponsService`/`AdminPromotionsService` (tocados pelas ondas de dinheiro fail-closed 22/24 — conferir sobreposição), `AdminSuspendedDriverMetricsService` (leitura `.in(...)` pela lista do chamador). Registrados sem toque: DELETE físico do `deleteClassified` (onda 17), falha pré-existente do G115 (onda 21) e decisões de produto pendentes seguem com o dono. **Nota de processo:** a tarefa pedia trabalho no clone do PC via Meu PC MCP; a fila do agente estava em 10 (6 executando + 4 na fila) e a SSOT do app manda entrega em patch local sem uso do PC — optei pela auditoria/correção local leve em worktree, registrada aqui sem disfarce.

`--agent admin-dados --onda onda-pc`
