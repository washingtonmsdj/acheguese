# Product & Platform Lifecycle

> Contrato arquitetural para ativação/pausa do Achegue-se.
>
> **Owners executáveis:**
> - domínios: `src/shared/config/productModuleRegistry.ts`;
> - capabilities horizontais: `src/shared/config/platformCapabilityRegistry.ts`;
> - avaliação cruzada de dependências: `src/shared/config/lifecycleRegistry.ts`.
>
> Este documento explica as regras; os registries são a autoridade runtime.

## Escopo do MVP

### Domínios de produto ativos

- `business` — Empresas (`/comercio`);
- `gastronomy` — Gastronomia (`/gastronomia`), depende de `business`;
- `services` — Serviços (`/servicos`);
- `events` — Eventos/Agenda (`/agenda`).

Corte vigente desde a decisão do dono de 2026-12-13 (o portal é a verdade
pública), registrado em `productModuleRegistry.ts`. Os demais domínios
declarados no registry permanecem `paused`.

### Capabilities horizontais ativas

- `auth`;
- `profiles`;
- `account`;
- `territory`;
- `location`;
- `notifications`;
- `central`;
- `map`;
- `nearby`;
- `search`;
- `messaging`.

Essas capabilities não são domínios de negócio. Elas podem atender Business hoje
e outros domínios quando forem certificados.

Dependências importantes:

- `notifications -> auth`: capability horizontal, independente do estado dos verticais;
- `messaging -> auth + profiles`: a capability permanece horizontal; providers Business/Classificados/Community são filtrados separadamente pelo lifecycle;
- `nearby -> map + location`: capability horizontal; providers de domínio são filtrados separadamente pelo lifecycle e Business é o provider MVP atual;
- Search só executa providers de domínios/capabilities habilitados;
- Map só projeta layers de domínios habilitados.

No MVP, Messaging registra somente o provider **Business Direct Messaging**.

## Por que separar domínio de capability

Não tratar Search, Messaging, Map ou Nearby como “módulos verticais”.

Exemplos:

- Search pode pesquisar Business hoje e Classificados no futuro;
- Messaging pode reunir Business, Classificados e Community sem pertencer a
  nenhum desses domínios; o provider Business estar ativo no MVP não transforma
  Business em dependência estrutural da capability;
- Notifications atende Conta, Business e futuros verticais sem pertencer a nenhum
  deles; pausar um vertical não deve pausar Notifications;
- Map pode projetar Business hoje e Turismo/Serviços depois;
- Nearby pode descobrir diferentes entidades no futuro.

O lifecycle horizontal permite ativar a infraestrutura sem reativar
implicitamente domínios pausados.

## Estados

### active

O domínio/capability pode participar do runtime quando todas as suas dependências
também estiverem efetivamente habilitadas.

### paused

O código pode permanecer versionado, mas a unidade pausada não pode:

- expor rota pública funcional;
- aparecer em navegação como funcionalidade disponível;
- executar prefetch/warmup;
- consultar dados apenas para preview oculto;
- registrar provider Search/Messaging;
- registrar layer público no Map;
- ser reaberta por alias, fallback ou redirect.

O comportamento é **fail-closed**.

## Dependências

Dependências são declaradas nos registries, nunca em exceções locais.

Exemplos atuais:

- `notifications` depende de `auth`, não de um módulo vertical;
- `messaging` depende de `auth` e `profiles`; os providers verticais são filtrados em `messagingProviderScope.ts`;
- `nearby` depende estruturalmente de `map` + `location`; providers verticais são lifecycle-scoped e seus rollout keys territoriais são injetados pelo app no boundary territorial;
- `gastronomy` está ativa e depende de `business` (`dependsOnProductModules` no registry);
- Mobility pode depender de Map sem transformar Map em domínio Mobility.

Quando uma capability precisa de dados de um domínio, o owner do domínio expõe
um port/facade/read model. O consumidor não acessa tabelas privadas do owner.

Exemplo:

`Map -> businessMapQueryService -> public_business_search`

## Search

Search é capability horizontal.

Regras:

- providers são registrados/avaliados pelo lifecycle;
- os providers públicos ativos são os buckets cujos domínios estão `active` e têm provider registrado: `businesses` (`business`), `professionals` (`services`) e `events` (`events`);
- payload stale de domínio pausado deve ser descartado também na apresentação;
- Search não vira owner dos dados pesquisados.

## Notifications

Notifications é capability horizontal de plataforma.

No MVP:

- Inbox canônica: `/notificacoes`;
- preferências canônicas: `/conta/notificacoes`;
- o owner permanece em `core/notifications`, independente de Business, Mobility, Gastronomy ou outro vertical;
- verticais publicam eventos de notificação por contratos/adapters, sem assumir ownership da Inbox;
- uma notificação originada por domínio `paused` pode continuar existindo no histórico, mas seu clique não pode reabrir rota daquele domínio; o fallback seguro é a Inbox;
- reativar uma vertical adiciona seu provider/adapter ao lifecycle sem exigir reconstruir Notifications.

## Messaging

Messaging é capability horizontal.

No MVP:

- Inbox canônica: `/mensagens`;
- thread Business: `/mensagens/business/:threadId`;
- provider ativo: Business Direct Messaging;
- Community e Classifieds mantêm agregados próprios, mas sem provider ativo;
- compartilhar Inbox não obriga compartilhar tabela;
- writes Business passam por RPCs server-owned, com RLS e realtime do agregado.

## Ativar um domínio

1. certificar owner e contratos;
2. declarar dependências;
3. mudar o status no `PRODUCT_MODULE_REGISTRY`;
4. habilitar providers/layers somente pelo lifecycle;
5. executar testes de fronteira, segurança e E2E;
6. atualizar Feature Map e Screen Map.

## Ativar uma capability

1. provar que o contrato é horizontal e não pertence a um domínio;
2. declarar dependências em capabilities/domínios;
3. certificar adapters/providers ativos;
4. mudar o status no `PLATFORM_CAPABILITY_REGISTRY`;
5. provar fail-closed para providers/domínios pausados;
6. executar ratchets/E2E da capability.

## Pausar

A pausa deve ocorrer no registry correto.

Qualquer tela/query/loader que continue operacional após `paused` é falha
arquitetural e deve ser corrigida no owner, não escondida na UI.

## Remover

“Removido” não é estado runtime.

1. pausar;
2. provar zero dependência ativa;
3. remover implementação, imports, rotas e assets;
4. remover entrada do registry;
5. manter migrations/histórico somente quando necessários para integridade;
6. provar ausência de referências órfãs.

## Redirects

Redirect só é permitido por compatibilidade pública legítima.

É proibido para:

- esconder registro inválido;
- mascarar domínio/capability pausada;
- compensar slug ausente;
- manter rota abandonada sem consumidor real;
- evitar corrigir o owner.

## Guardrails

- `src/app/config/__tests__/productModuleRegistry.spec.ts`;
- `src/app/config/__tests__/platformCapabilityRegistry.spec.ts`;
- `src/app/config/__tests__/launchScope.spec.ts`;
- `tests/architecture/mvp-core-module-boundary.test.ts`;
- `tests/architecture/business-messaging-mvp.test.ts`;
- `tests/architecture/map-business-bounded-read.test.ts`;
- `tests/architecture/nearby-proximity-truthfulness.test.ts`;
- `tests/e2e/launch-scope-public.spec.ts`.

Regra central:

> **Domínio pausado pode existir no repositório, mas não no produto ativo.
> Capability horizontal ativa só pode consumir providers/layers de owners
> efetivamente habilitados.**

## Regra obrigatória — vertical != capability horizontal != provider

Esta separação é um **invariante arquitetural**, não uma preferência de implementação.

1. **Domínio/módulo vertical** (`PRODUCT_MODULE_REGISTRY`): Business, Mobility, Gastronomy, Services, Classifieds, Community, Events, Jobs, Education, Tourist Points e demais produtos.
2. **Capability horizontal** (`PLATFORM_CAPABILITY_REGISTRY`): Auth, Profiles/Account, Territory, Location, Map, Nearby, Search, Messaging, Notifications e Central.
3. **Provider/adapter**: integração de um domínio vertical com uma capability horizontal.

Consequências obrigatórias:

- pausar uma vertical **não pausa** automaticamente Notifications, Messaging, Nearby, Search, Map ou outra capability horizontal;
- uma capability horizontal não deve depender estruturalmente de uma única vertical só porque ela é o único provider do MVP;
- providers são filtrados pelo lifecycle do domínio; provider de domínio `paused` não pode consultar, renderizar, prefetchar, navegar nem publicar resultado acionável pela capability;
- reativar uma vertical significa certificar seu owner, mudar `paused -> active`, habilitar/registrar seus providers e executar os ratchets; não reescrever a capability;
- se nenhum provider estiver ativo, a capability deve falhar fechado com estado vazio/indisponível honesto, sem abrir domínio pausado;
- código preservado de vertical pausada pode permanecer no repositório, mas fora do grafo runtime ativo.

Estado do MVP no corte vigente (decisão do dono de 2026-12-13):

- verticais ativas: `business`, `gastronomy`, `services`, `events`;
- horizontais ativas incluem Map, Nearby, Search, Messaging e Notifications;
- Messaging: owner horizontal + provider Business Direct Messaging;
- Map: owner horizontal; layers de domínio são providers lifecycle-scoped e Business é o único provider ativo no MVP;
- Nearby: owner horizontal, dependências estruturais Map + Location, provider Business de proximidade gated separadamente;
- Search: owner horizontal; buckets de domínio são autorizados por `searchProviderScope.ts` conforme o lifecycle — `businesses`, `professionals` e `events` no corte vigente;
- Notifications: owner horizontal; eventos podem vir de verticais, mas payload stale de vertical pausada não pode reabrir o domínio; ações da Inbox passam por `notificationActionScope.ts`.

**Regra para próximas IAs/chats:** nunca inferir que “MVP focado em Empresas” significa desativar funcionalidades horizontais do site. Antes de alterar lifecycle, classificar a peça como vertical, horizontal ou provider.

## Cobertura territorial de capabilities com providers

Uma capability horizontal não deve reutilizar silenciosamente o rollout de uma vertical como se fossem a mesma unidade.

Para Map e Nearby:

- `mapLayerProviderScope.ts` decide quais layers/providers do Mapa estão ativos;
- `nearbyProviderScope.ts` decide quais providers Nearby estão ativos;
- cada provider ativo possui um `ModuleKey` de rollout territorial;
- `core/maps` mantém contratos/registry de providers, mas não importa `app/config` nem decide lifecycle;
- `ActiveTerritorialLayout` injeta esses keys no `TerritorialLayout`;
- `TerritorialLayout` permanece em `core` e não importa `app/config`;
- a cobertura de grupo é agregada com semântica **OR por membro**: um bairro participa da surface se pelo menos um provider ativo estiver liberado nele;
- `activeMemberIds` é a união dos membros cobertos pelos providers ativos;
- zero providers ou zero membros cobertos permanece fail-closed.

No MVP, Business continua sendo o único provider tanto de layer do Mapa quanto de Nearby. O resultado público permanece equivalente ao comportamento anterior, mas `mapa -> Business` e `nearby -> Business` deixam de ser acoplamentos estruturais.

### Search provider boundary

- `core/search` registra providers e orquestra busca federada, mas **não decide lifecycle**;
- `searchProviderScope.ts` em `app/config` converte módulos ativos em `SearchBucket`s autorizados;
- `BuscaPage` injeta `providerBuckets` em `useGlobalSearch`;
- `SearchService.search()` sem buckets autorizados executa zero providers (fail-closed);
- providers de domínios pausados permanecem lazy e não carregam seus owners;
- ativar um novo domínio pesquisável exige certificar a vertical e incluí-la no provider scope; não editar `SearchService` para criar branch por domínio.

### Notifications action/lifecycle boundary

- materialização e publicação cross-user continuam server-owned por `private.notification_outbox`, `private.enqueue_notification` e brokers de domínio;
- `core/notifications` permanece owner horizontal de leitura, realtime, preferências e ack da Inbox;
- `NotificationItem` não navega diretamente para `notification.action_url`; o app resolve o destino por `notificationActionScope.ts`;
- ação interna de domínio/capability ativa preserva URL e label originais;
- ação de vertical pausada ou rota aposentada cai em `/notificacoes` com label honesto, sem reabrir owner inativo;
- notificações históricas podem continuar visíveis; lifecycle controla a ação, não apaga histórico;
- URLs HTTPS externas continuam sujeitas ao `SafeLink`; a policy de lifecycle não substitui validação de segurança de URL;
- reativar uma vertical deve permitir novamente seus destinos pelo lifecycle existente, sem editar `NotificationItem` por domínio.

## Boundary do shell ativo

O shell público/horizontal também obedece ao lifecycle.

- `AppLayoutSidebar.tsx` só pode manter comportamento especial para superfícies realmente ativas;
- URLs de Community, Classifieds, Jobs, Education, Groups ou outra vertical pausada não recebem shell/layout especial para simular preservação de produto;
- `navigation.config.ts` pode manter metadata declarativa filtrada pelo lifecycle, mas não pode importar owners/route services de verticais pausadas para montar o runtime ativo;
- URL de vertical pausada ou rota antiga sem owner ativo segue para o `NotFound` canônico usando o shell ativo normal;
- reativar uma vertical deve ocorrer pelo registry/route owner e então pelo shell ativo, não por condicionais antecipadas no layout.
