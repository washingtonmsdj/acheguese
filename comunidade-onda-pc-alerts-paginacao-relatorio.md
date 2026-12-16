# Comunidade — relatório (onda-pc, 13/12/2026)

Agente: comunidade (reposição do despertador 06:52). SSOT lida antes de começar; relatório GIT-34 lido. Fecha o item pendente nº 3 da GIT-34: trabalho não entregue da frente interrompida em `acheguese-comunidade-wt` (CommunityAlertService + spec) — localizado, validado e empacotado.

## Defeito provado (vermelho-antes)
- `CommunityAlertService.getAlerts` buscava janela heurística `min(limite*3, 300)` e filtrava `status === "ativo"` no cliente (status público é derivado de `removed_at` + status bruto, e leitores privilegiados enxergam além de "ativo"): alertas ativos além da janela **sumiam do feed**.
- `getBySpatialRadius` fazia o mesmo com teto 600 e distância julgada no cliente: alertas dentro do raio mais antigos que os 600 mais recentes do território **nunca chegavam ao mapa**.
- Prova: spec nova aplicada sozinha sobre a base limpa `32bb92e` → **4 falharam / 1 passou** (o que passa já era satisfeito pelo código antigo).

## Correção na raiz (herdada da frente interrompida, validada)
- Ambos os métodos passam a **paginar o conjunto filtrado** (`range` em páginas de 1000, ordenação determinística `created_at desc, id desc`) até satisfazer o limite pedido ou esgotar o conjunto — sem teto heurístico.
- Guarda nova: `limit` não-finito ou ≤ 0 devolve `[]` (antes podia virar janela inválida).
- Erro numa página seguinte mantém a postura histórica do método: devolve `[]`, nunca parcial disfarçado (coberto por teste).

## Provas
- Verde na worktree da lane: spec nova **5/5**.
- Apply-check obrigatório (SSOT): patch aplicado **da raiz** sobre worktree fresca de `32bb92e` → aplica limpo, os 2 arquivos **byte a byte idênticos** à lane, spec **5/5 verde na árvore aplicada**.
- Regressão vizinha na árvore aplicada: `alertReportWriteGate.spec.ts` **6/6** (total da rodada: 11/11).
- Regras de VM limpa respeitadas: só spec alvo com timeout 280s, teto de 3 vitest observado (rodei com 1–2 em paralelo de outras lanes), sem `tsc` de projeto, sem build, sem Vite/preview, TMPDIR local da worktree, nenhuma varredura na raiz. Worktree descartável do apply-check removida; nenhum job de PC aberto.

## Entrega
- Patch: `comunidade-onda-pc-alerts-paginacao.patch` (13.617 B, 2 arquivos, 291+/51−): `CommunityAlertService.ts` + `CommunityAlertServiceExhaustiveOndaPc.spec.ts` (nova).
- Integração **só local**, sem commit/push — aguarda liberação do dono (SSOT); entra na fila da lane de integração após os 7 patches do cumulativo GIT-34.

## Ressalvas
- Paginação exaustiva lê o conjunto filtrado inteiro quando o limite não é satisfeito cedo — custo aceito pela correção (feed/mapa corretos), mas se a tabela crescer muito, o próximo passo é empurrar o filtro de status/raio para o banco (RPC/view), não voltar à janela heurística.
- Specs amplas da área comunidade não rodadas nesta VM (regra da SSOT: bateria ampla é do CI remoto pós-integração).

--agent comunidade --onda onda-pc
