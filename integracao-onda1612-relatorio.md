# Integração onda 1612 — fila completa sobre a main atual, manifesto atualizado (16/12/2026)

Agente: integracao-git. SSOT lida antes de começar (arquivo vigente em `acheguese-arquivo-finalizacao-2026-12-13/raiz/SSOT-REGRAS-ACHEGUESE.md`); relatórios GIT-34/35/36 lidos. **Integração só local, sem commit/push, zero uso do PC** — main intacta. Durante a onda: ordem do dono de segurar mesclas/pushes até o relatório de sincronização local × remoto pousar (esta lane já era só apply-check local — nada mudou) e, no fim, concluir só esta tarefa e encerrar.

## Base
- Main conferida na hora e no fechamento: **`aa61167`** (`aa611678b5e19e264ce3918ed697ab8b2c411fc9`).

## O que esta onda fez de novo
As GIT-35/36 provaram a rota curta (cumulativo GIT-34 + mobilidade nº 2 e nº 3). Faltava provar **a fila inteira** de patches soltos em `acheguese-remoto/` sobre a main atual, em sequência. Feito em worktree própria dentro do workspace (`git-integracao-1612-wt`, detached em `aa61167`), `git apply --check` + `git apply` **da raiz**, log em `integracao-onda1612-applycheck.log` (v1) e `integracao-onda1612-applycheck-v2.log` (sequência final).

## Sequência final provada — 21 patches, 102 arquivos, zero conflito
Ordem: GIT-34 cumulativo → mobilidade duração-formatada → mobilidade2 G64 → admin cupons/promoções stats → comunidade alerts paginação → empresas aberto-agora → empresas2 business-hours SSOT → empresas3 getClosingTime → gastronomia cart/checkout currency → mapa canvas className → mobilidade admin-analytics-2 → mobilidade diretório-motoristas → mobilidade entregas → mobilidade entregas G69/G82 → mobilidade onboarding → mobilidade disponibilidade2 → mobilidade segurança-autoridade → SEO perf preconnect → **serviços verified-badge → serviços3 category-label → serviços2 accepting-clients** (ordem corrigida, ver abaixo).

**Entrega consolidada:** `integracao-onda1612-cumulativo.patch` (253.796 B, **102 arquivos, 2.942+/475−**) — gerado da árvore sequencial e **re-verificado**: aplica limpo em worktree fresca de `aa61167` e reproduz a árvore idêntica (`git write-tree` = `be9dee8c240139df73bad9e110261ee232cd8fa1` nas duas). Na liberação, é 1 passo em vez de 21.

## Diagnósticos (provados, não presumidos)
1. **Família serviços — era ordem, não defeito:** na ordem 1→2→3, o `servicos3-category-label` falhava em `ServiceCard.tsx:34` (o serviços2 muda o contexto). Sozinho na base ele aplica limpo, e na ordem **1→3→2** os três aplicam limpos em sequência (provado em worktree de diagnóstico e reconfirmado na sequência final v2).
2. **`mobilidade-seguranca-g84-aperto` × `mobilidade-seguranca-autoridade` — conflito real, nas DUAS ordens:** ambos reescrevem a mesma spec `MobilityAdminMfaAuthorityG84.test.ts` (hunks sobrepostos nas linhas 43/45). Sozinho na base, o aperto aplica limpo. **Ficou FORA do cumulativo.** Resolução na integração: mescla manual da spec (ou a lane dona regenera o aperto sobre a autoridade) — não é 3-way cego, porque os dois lados editam as mesmas asserções.
3. **`achegue-se-at4-plural-network-i18n.patch` (raiz do workspace) NÃO é deste repo:** os caminhos são `system/services/i18n/…` (OrdaX OS). Removido da fila do Achegue-se e registrado aqui pra não ser confundido de novo.

## Manifesto atualizado (estado da fila)
- ✅ **No cumulativo onda1612 (21 patches):** os 7 originais do GIT-34 (via cumulativo dele, incl. acessibilidade rebase, admin notificações/mobilidade analytics, segurança onda37 PostgREST-or, comunidade comentário, comércio busca, pricing test) + mobilidade nº 2 e nº 3 + os 12 novos desta onda (admin cupons, comunidade alerts, empresas ×3, gastronomia cart, mapa canvas, mobilidade ×6 restantes, SEO perf, serviços ×3).
- ⛔ **Fora, com motivo:** `mobilidade-seguranca-g84-aperto` (conflito real com o autoridade — item 2 acima); `mobilidade-onda-pc-autoridade-disponibilidade` e `admin-onda-pc-notificacoes-mobilidade-analytics` e `acessibilidade-onda2-3-rebase-32bb92e` **não reaplicar isolados** (já estão dentro do cumulativo GIT-34); superados antigos seguem fora (`acheguese-integ-consolidado`, `acheguese-integ-19lanes`, `acheguese-acessibilidade-onda2-3` original).
- 🔒 **Travado por decisão do dono:** aplicar/commitar qualquer coisa na main — SSOT (integração só local) + ordem desta madrugada de segurar mesclas até o relatório de sincronização local × remoto. Renumeração de migrations do plano antigo: nenhum patch desta fila atual traz migration nova (só código/testes) — nada a renumerar nesta leva.

## Provas e ressalvas honestas
- Apply-check sequencial v1 (ordem ingênua): 20/23 — as 3 falhas viraram os diagnósticos acima. V2 (ordem corrigida, sem os 2 excluídos): **21/21**, 102 entradas de status.
- **Specs NÃO rodaram nesta onda:** no disparo havia 11 processos vitest de outras frentes na VM (teto da SSOT = 3) — a regra manda esperar a vaga e a onda foi encerrada por ordem do dono antes. As specs individuais estão verdes pelas lanes de origem e a rota curta teve 27/27 na GIT-36; a rodada ampla sobre a árvore cumulativa segue como 1º passo pós-liberação, junto do CI remoto.
- Worktrees `git-integracao-1612-wt` e `git-integracao-1612-wt2` removidas ao fechar; main local intacta em `aa61167`, sem commit/push; sem Vite/preview, sem `tsc` de projeto, sem build, sem varredura na raiz. Scripts e logs da onda ficam em `acheguese-remoto/integracao-onda1612-*`.

--agent integracao-git --onda onda-integracao-1612
