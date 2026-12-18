# Achegue-se

Plataforma hiperlocal, territory-first e modular, construída para conectar moradores às empresas e serviços do próprio território.

> **MVP atual — corte vigente desde a decisão do dono de 2026-12-13** (o portal do Complexo do Nordeste é a verdade pública).
>
> **Domínios de produto ativos:** Business / Comércio (`business` → `/comercio`), Gastronomia (`gastronomy` → `/gastronomia`), Serviços (`services` → `/servicos`) e Eventos (`events` → `/agenda`).
>
> **Capabilities horizontais ativas:** Mapa, Perto de mim, Busca, Mensagens, Notificações, Auth, Perfis/Conta, Território, Localização e Central.
>
> Mensagens e Notificações pertencem à plataforma Achegue-se. Verticais podem fornecer providers/eventos, mas pausar uma vertical não desativa essas capabilities.
>
> Community, Classificados, Pontos Turísticos, Educação, Vagas, Comunicação, Mobilidade, Cupons, Gamificação, Alertas/Problemas/Achados e Perdidos/Comunicação comunitários, Safety familiar, Billing, Analytics público e demais domínios permanecem pausados até certificação individual. A lista executável completa, chave a chave, está na seção Lifecycle abaixo e espelha os registries do código.

## Estado de entrega

O núcleo funcional do MVP está concentrado nos quatro domínios ativos (Business, Gastronomia, Serviços e Eventos) e nas capabilities horizontais ativas. **O lançamento ainda não está homologado:** #305 continua governando a saúde do Data API/PostgREST; #660 bloqueia qualquer novo DB push até reconciliar o lineage das migrations; e #649 só fecha após a correção transacional de Business, já integrada pela #662, ser implantada e certificada no backend real.

O antigo blocker Vercel #445 foi fechado em 13/11/2026 após um deployment Production `READY` do `main` exato, com os domínios públicos apontando para o projeto Achegue-se. A PR #621 foi encerrada sem merge porque a `main` a supersedeu. Todo novo delta deployável continua exigindo sua própria prova `READY`/smoke; CI verde sozinho não equivale a produção homologada. Não ampliar timeout, afrouxar RLS ou criar fallback para esconder indisponibilidade.

A certificação vigente cobre Auth/Conta, Business lifecycle e Business Messaging no runtime aceito; Gastronomia e Eventos têm certificação offline das superfícies públicas do portal e Serviços tem suíte própria de specs, sem que isso declare certificação live antes da linhagem de migrations certificada (#660). Notificações permanecem capability horizontal ativa e com boundary live de RLS/RPC auditado; não se deve transformar ausência de um cenário específico no smoke agregado em afirmação de cobertura que o teste não executou.

O frontend ativo está em fase final de fechamento. Comércio/Empresas, Gastronomia, Serviços, Agenda/Eventos, Central, Perto de mim e fluxos de criação/edição já receberam o acabamento do MVP. A aplicação pública deve ser servida diretamente nos domínios do Achegue-se; mounts, redirects ou anúncios de produtos externos não fazem parte do release.

## Stack

- React 18 + TypeScript + Vite
- Supabase (PostgreSQL, Auth, Storage, Edge Functions)
- Tailwind + Radix UI
- Vitest + Playwright

## Estrutura do código

```text
src/
  app/            shell da aplicação, rotas, providers e lifecycle
  core/           contratos e capacidades transversais (SSOT)
  modules/        bounded contexts de produto
  shared/         UI, design system e utilitários compartilhados
  integrations/   adaptadores externos
```

`src/features` foi aposentado e não deve ser recriado. Código novo entra diretamente no owner canônico em `app`, `core`, `modules`, `shared` ou `integrations`.

## Lifecycle

As autoridades executáveis são:

- `src/app/config/productModuleRegistry.ts` — domínios de produto;
- `src/app/config/platformCapabilityRegistry.ts` — capabilities horizontais;
- `src/app/config/lifecycleRegistry.ts` — avaliação cruzada.

Estado do MVP — espelho chave a chave dos registries (guard em `tests/architecture/readme-registry-ssot.test.ts` falha se este README divergir do código):

- Domínios de produto ativos: `business: active`, `gastronomy: active` (depende de `business`), `services: active`, `events: active`;
- Domínios de produto pausados: `community: paused`, `classifieds: paused`, `touristPoints: paused`, `education: paused`, `jobs: paused`, `communication: paused`, `mobility: paused`, `coupons: paused`, `gamification: paused`, `communityAlerts: paused`, `communityIssues: paused`, `communityLostFound: paused`, `communityCommunication: paused`, `familySafety: paused`, `billing: paused`, `publicAnalytics: paused`;
- Capabilities horizontais ativas: `auth: active`, `profiles: active`, `account: active`, `territory: active`, `location: active`, `notifications: active`, `central: active`, `map: active`, `nearby: active`, `search: active`, `messaging: active` (nenhuma capability pausada no corte vigente);
- Mensagens e Notificações não dependem de `business` nem de qualquer outro módulo de produto;
- Providers de Mapa/Nearby/Busca/Mensagens são filtrados pelo lifecycle: só domínios ativos contribuem, cada um no seu escopo (`src/app/config/*Scope.ts` é projeção, não autoridade).

### Rollout territorial — autoridade única

Lifecycle (acima) decide se um domínio/capability participa do produto. A disponibilidade operacional por território tem **uma única autoridade**: a tabela `module_rollouts`, acessada pelo sistema transversal em `src/core/rollout/` (`src/core/rollout/services/RolloutService.ts` + repository). Serviços de domínio como `BusinessRolloutService` apenas delegam a esse sistema — não são autoridades paralelas. Mutação administrativa de rollout só ocorre pelo broker `supabase/functions/admin-rollout-rpc/index.ts` (admin + MFA, escrita `service_role`); o browser não escreve direto em `module_rollouts`. Rollout territorial não reativa domínio `paused` no registry: sem `active` no lifecycle, não há superfície, provider ou layer, ainda que exista linha de rollout.

Domínio pausado pode continuar versionado para evolução pós-MVP, mas não participa de rota funcional, prefetch/warmup, provider ativo, evento acionável, navegação, CTA nem layer do Mapa enquanto estiver `paused`. Pausar um domínio remove apenas suas contribuições; não desativa capabilities horizontais da plataforma.

Contrato completo: [`docs/03-architecture/PRODUCT_MODULE_LIFECYCLE.md`](./docs/03-architecture/PRODUCT_MODULE_LIFECYCLE.md).

## Setup rápido

```bash
npm install
npm run dev
```

## Validações principais

```bash
npm run security:validate
npm run validate:ssot
npm run validate:architecture:incremental -- --json
npm run validate:architecture:governance -- --json
npm run validate:taxonomy
npm run validate:docs-structure
npm run typecheck
npm run build
```

Os workflows pesados adicionam contratos de Auth/session, regressão do MVP, boundaries territoriais e Playwright público. O build canônico também exige `npm audit --omit=dev`; o audit de produção do candidato vigente está limpo. Findings dev-only permanecem sob a autoridade de residuals e não devem ser “corrigidos” por upgrade major forçado.

## Leitura para inspeção

A documentação possui uma única porta de entrada canônica:

- [`docs/README.md`](./docs/README.md) — índice, precedência e trilha de inspeção;
- [`docs/FEATURE-MAP.md`](./docs/FEATURE-MAP.md) — escopo funcional vigente;
- [`docs/SCREEN-MAP.md`](./docs/SCREEN-MAP.md) — rotas e superfícies;
- [`docs/03-architecture/CURRENT_RULES.md`](./docs/03-architecture/CURRENT_RULES.md) — regras arquiteturais;
- [`docs/08-roadmap/EXECUCAO_MAIN_ONLY.md`](./docs/08-roadmap/EXECUCAO_MAIN_ONLY.md) — execução corrente e Definition of Done;
- [`SECURITY.md`](./SECURITY.md) — segurança e gates.

`docs/10-archive/` contém somente histórico, checkpoints e material supersedido. Nada no archive substitui uma fonte viva.

## Política da `main`

- `main` é a linha canônica de integração.
- Durante a certificação final, mudanças operacionais seguem o fluxo protegido vigente e retornam à `main` imediatamente após os gates.
- Não duplicar funcionalidades já implementadas em branches paralelas.
- Mudança persistente de schema exige migration versionada.
- Commit/merge não equivale a produção validada.
- Não reduzir gates para obter verde.
- Código, documentação, testes e runtime devem apontar para o mesmo owner/SSOT.
- Correções devem atacar a causa raiz; paliativos e redirects de compatibilidade não são mecanismo de lifecycle.

## Higiene de repositório

A raiz mantém somente documentação de entrada/governança transversal. Planos concluídos, handoffs encerrados, auditorias históricas e especificações de módulos pausados não permanecem misturados com documentação viva.

A regra para manutenção é simples: **owner claro, uma autoridade por assunto, histórico no archive/Git e nenhuma documentação antiga apresentada como estado atual.**
