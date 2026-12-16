# Lane MOBILIDADE G143/PAINEL — onda-despertador-0218 (relatório de auditoria)

**Fechada sem patch: nenhuma divergência real provada entre a spec G143 e o painel na main atual (`aa61167`). Spec verde na árvore limpa e consumo do painel auditado ponto a ponto — sem defeito, sem patch especulativo. Sem commit/push, zero PC.**

## Alvo

Candidato "G143 × painel (integração)" do relatório `mobilidade-onda-pc-autoridade-disponibilidade-relatorio.md`: conferir se o painel (`BoardingPointsPanel`) diverge da semântica de recorrência travada pela spec `BoardingPointRecurrenceSemanticsG143` (amostra recente limitada, sem limiar global de popularidade, contagem rotulada como ocorrência na amostra).

## Provas

- **Spec alvo verde na árvore limpa:** worktree própria da main atual `aa61167`, `BoardingPointRecurrenceSemanticsG143` = **3/3** (`--pool=forks`, timeout 280s, TMPDIR local).
- **Regressão vizinha:** `BoardingPointReadOwnershipG144` = **2/2** na mesma worktree.
- **Sem deriva entre bases:** `git diff 32bb92e..aa61167` vazio para spec, painel e serviço — o candidato era de integração e a integração não introduziu divergência nesses arquivos.

## Auditoria do consumo (escopada em `src/core/mobility` + `src/modules/mobility`)

- **Serviço** (`BoardingPointService.ts`): `listRecentFrequentPoints(limit = 20)` lê as **300** `ride_requests` mais recentes (`RECENT_BOARDING_POINT_SAMPLE_LIMIT = 300`, `order created_at desc`), agrega por `pickup_location_id`, ordena por contagem desc. e corta no `limit`. Não existe `listMostUsedPoints`, campo `popular:` nem limiar `ridesCount >= 5`.
- **Painel** (`BoardingPointsPanel.tsx`): único consumidor vivo do serviço (grep escopado: fora testes, só o painel chama `listRecentFrequentPoints(20)` e consome `rides_count`). Rótulos fiéis à semântica da amostra: subtítulo "Locais recorrentes nas corridas recentes…", descrição do serviço "Ponto recorrente entre as corridas recentes analisadas" e contagem exibida como "{n} ocorrências na amostra recente" (com acento, como a spec exige). Sem badge/texto "Popular", sem `point.popular`, sem "corridas neste ponto" (que implicaria total global).
- **Conclusão:** `rides_count` é apresentado exatamente como o que é — ocorrências dentro da amostra recente de 300 — em todos os textos visíveis do painel. Nada a corrigir na raiz; qualquer patch seria especulativo.

## Ressalvas

- A spec G143 é estática (lê os arquivos-fonte); ela trava os textos/contratos acima, mas não executa a agregação — comportamento em runtime segue coberto pelas demais specs da área (G144 verde nesta rodada).
- Módulo `mobility` segue `paused`; nada foi ativado nem inventado.
- Regras de VM limpa cumpridas: vitest só nos arquivos alvo, `--pool=forks`, sem tsc de projeto, sem build, sem preview; worktree e symlink de `node_modules` removidos ao fechar. (Nota: o `node_modules` emprestado de `mob2-wt` estava incompleto — faltava `@jridgewell/sourcemap-codec`; usado o de `acheguese-a11y-wt-pc`, íntegro.)

## Entregas

- Patch: **nenhum** (sem defeito provado).
- Relatório: este arquivo.

--agent mobilidade-g143 --onda onda-despertador-0218
