# Próximos passos — lançamento MVP

Este arquivo é apenas o resumo de execução. O SSOT operacional é `EXECUCAO_MAIN_ONLY.md`; o lifecycle executável está nos registries de `src/app/config`.

## Escopo vigente

**Domínios ativos:** Business / Empresas, Gastronomia, Serviços e Eventos (decisão do dono de 2026-12-13).

**Capabilities horizontais ativas:** Mapa, Perto de mim, Busca, Mensagens, Notificações, Auth, Perfis/Conta, Território, Localização e Central.

Todos os demais domínios permanecem `paused` até certificação individual. Pausar vertical não pausa capability horizontal; apenas retira seus providers.

## Fechado nesta etapa

- Central de Empresas, Perto de mim e fluxo Criar/Editar convergidos visualmente com o MVP;
- Busca pública sem copy de arquitetura interna;
- horários que atravessam meia-noite tratados no catálogo;
- detalhe público de Empresa passou a usar `BusinessHoursService` como autoridade de aberto/fechado;
- teste arquitetural impede retorno da aritmética manual de horários no detalhe;
- handoff CP-016 concluído arquivado;
- `RECOVERY-ROADMAP.md` supersedido removido da árvore viva;
- especificações antigas de Feed/Post retiradas da UX ativa porque Community permanece pausado;
- `docs/README.md` e `docs/08-roadmap/README.md` separam SSOT vivo, planos futuros e histórico;
- **#305 — Supabase:** o fechamento e o smoke anteriores são evidência histórica; o gate foi reaberto após nova degradação do Data API/PostgREST e continua aberto;
- **#445 — Vercel:** fechado em 13/11/2026 após Production `READY` do `main` exato; novos deltas continuam exigindo sua própria prova de deployment/smoke;
- Account passou nos três viewports do smoke autenticado;
- Business lifecycle e Business Messaging passaram no mesmo gate de release;
- o build canônico confirmou `npm audit --omit=dev` com zero vulnerabilidades de produção.

## Agora

1. finalizar o acabamento de frontend sem ampliar escopo:
   - alinhar o shell geral de Criar/Editar onde ainda houver divergência visual objetiva;
   - fazer a última revisão responsiva e de consistência em Empresas, Busca, Mapa e Perto de mim;
   - revisar Mensagens e Notificações como capabilities horizontais, sem fazê-las depender de Business;
   - corrigir somente problemas objetivos encontrados nessa revisão;

2. continuar a higiene final do repositório:
   - remover código órfão somente com prova de não uso;
   - arquivar documento concluído/supersedido em vez de mantê-lo como backlog vivo;
   - preservar manifests, baselines e documentos consumidos por tooling;
   - manter histórico em checkpoints/archive/Git;
   - não apagar módulos pós-MVP apenas por estarem `paused`;

3. preservar a prontidão do `main`:
   - **#305 e #660 estão abertos** e impedem a homologação final;
   - o P0 Business **#649** já tem a correção transacional integrada pela #662, mas ainda exige rollout e certificação no backend real;
   - #621 foi encerrada sem merge e não é mais autoridade de release;
   - regressão de Supabase/Auth, release identity ou runtime mantém ou reabre o gate correspondente;
   - todo delta deployável novo exige nova prova de Production `READY` ou equivalência de fingerprint aceita pela política canônica;
   - somente paths explicitamente classificados como skippable podem receber `Ignored Build Step`; documentos críticos de governança que participam do fingerprint, como `EXECUCAO_MAIN_ONLY.md`, exigem nova prova de release mesmo sem alterar bytes de aplicação;

4. resolver os P0 e gates ativos com prova atual:
   - conferir rotas reais de `locations`/`territorial_groups` e estabilidade PostgREST (#305);
   - reconciliar o lineage de migrations antes de qualquer DB push (#660);
   - implantar e certificar a atomicidade/idempotência já integrada no broker SQL/Address (#649);
   - comprovar Production `READY` e smoke do conteúdo final do `main`;

5. manter as dívidas corretamente fail-closed:
   - #68 continua como dívida LGPD avançada, sem habilitar exportação/purge antes de certificação;
   - #85 permanece hardening contínuo, não blocker genérico de lançamento;
   - #28 depende de permissão administrativa suficiente para comprovar a proteção clássica da `main`;
   - #447/#448 continuam condicionadas à autoridade OrdaX e não bloqueiam Business/Mapa/Nearby/Busca/Mensagens do Achegue-se;
   - #50/#118 continuam pós-MVP;

6. promover o primeiro release somente após fechar #305 e #660, certificar #649 e comprovar o deployment final, mantendo verdes os owners ativos:
   - Business;
   - Mapa;
   - Perto de mim;
   - Busca;
   - Mensagens;
   - Notificações;
   - Conta/Auth;
   - lifecycle/SSOT;
   - security/build/release identity.

## Pós-MVP preservado — OrdaX como integração, não dependência

A direção first-party com OrdaX está preservada, mas **não entra no MVP atual** e não altera o lifecycle vigente.

Princípio permanente:

> **Achegue-se descobre e conecta. OrdaX organiza e opera.**

Quando a janela futura abrir:

1. manter Achegue-se independente e territory-first;
2. provar primeiro o Product OAuth real read-only com redirect HTTPS, duas contas e múltiplos Spaces;
3. oferecer `Conectar OrdaX` como ação opt-in e revogável;
4. manter Business/Mapa/Nearby/Busca funcionando mesmo sem OrdaX;
5. somente depois avaliar publication scopes separados para ofertas, vagas, eventos ou outras projeções públicas;
6. nunca ler banco OrdaX diretamente nem compartilhar `service_role`/foreign key;
7. manter Education, Vagas/Oportunidades, Cupons/Ofertas e demais módulos `paused` até seus próprios gates de ativação.

Ownership futuro permanece separado:

- Achegue-se: território, descoberta, Mapa, Perto de mim, Business público, SEO e páginas públicas;
- OrdaX: Account, Spaces, operação privada, Network, Intelligence e portais privados autorizados.

Dados escolares privados, saúde, menores, Memory, mensagens privadas, localização sensível e dados internos de empresa não podem virar projeção pública ou targeting comercial.

Detalhes: `docs/03-architecture/ORDAX_FIRST_PARTY_INTEGRATION.md`.

## Proibições

- sem redirects de compatibilidade;
- sem fallback para esconder falha;
- sem feature flag local paralela ao lifecycle;
- sem mock tratado como dado real;
- sem consulta a domínio pausado para montar UI oculta;
- sem novo owner para responsabilidade já existente;
- sem documento vivo com snapshot antigo de blocker tratado como estado atual;
- sem apagar histórico necessário para auditoria ou proveniência;
- sem commit artificial de runtime para contornar `Ignored Build Step` ou equivalência de fingerprint;
- sem ampliar a allowlist de paths skippable apenas para evitar build de um input crítico de release;
- sem `npm audit fix --force`/upgrade major apenas para silenciar finding dev-only quando o audit de produção está limpo;
- sem transformar Achegue-se em frontend obrigatório do OrdaX ou OrdaX em banco obrigatório do Achegue-se.

Detalhes e critérios completos: `EXECUCAO_MAIN_ONLY.md`.
