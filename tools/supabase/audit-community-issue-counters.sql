-- Auditoria historica dos contadores de issues civicas (somente leitura).
--
-- Contexto: a migration 20261212250000 criou 3 CHECKs NOT VALID em
-- public.community_issues (support_count/comments_count/report_count
-- nao-negativos). NOT VALID protege toda escrita nova, mas nao prova as
-- linhas que ja existiam. Rode esta auditoria no banco alvo antes de
-- qualquer VALIDATE CONSTRAINT: violations = 0 nas tres = seguro.
--
-- Resultado: uma linha por contador, com a quantidade de linhas que
-- violam a regra e ate 5 ids de exemplo. Nenhum dado pessoal e lido:
-- so ids e os contadores da regra. NULL nao viola (espelha a CHECK).
--
-- Onda 9 (decisao do mantenedor): a segunda consulta lista os ORFAOS do
-- comments_count — issues com comments_count > 0. Como nenhuma entidade
-- de comentario referencia issues na linhagem, valor > 0 nao tem fonte
-- possivel: ou e escrita direta antiga, ou o ambiente alvo tem tabela
-- de comentarios de issue FORA da linhagem (drift de painel). Antes de
-- qualquer correcao, confirme no ambiente alvo se existe tabela de
-- comentarios de issue fora das migrations:
--   - NAO existe: o valor e falso por construcao; a correcao sancionada
--     e zerar os orfaos com a flag interna ligada na transacao
--     (SET LOCAL acheguese.internal_social_write = 'on'), que e o unico
--     caminho que o guard da migration 20261212270000 aceita.
--   - Existe: NAO zere. O caminho e trazer a tabela pra linhagem e
--     ligar trigger de contagem no padrao de support/report, e so
--     entao dropar o guard de congelamento.

SELECT constraint_name, violations, sample_ids
FROM (
  SELECT 'community_issues_support_count_non_negative' AS constraint_name,
         count(*) FILTER (WHERE support_count < 0) AS violations,
         (array_agg(id::text)
            FILTER (WHERE support_count < 0))[1:5] AS sample_ids
  FROM public.community_issues
  UNION ALL
  SELECT 'community_issues_comments_count_non_negative',
         count(*) FILTER (WHERE comments_count < 0),
         (array_agg(id::text)
            FILTER (WHERE comments_count < 0))[1:5]
  FROM public.community_issues
  UNION ALL
  SELECT 'community_issues_report_count_non_negative',
         count(*) FILTER (WHERE report_count < 0),
         (array_agg(id::text)
            FILTER (WHERE report_count < 0))[1:5]
  FROM public.community_issues
) audit;

-- Orfaos do comments_count (onda 9): > 0 = sem fonte possivel na
-- linhagem. violations aqui nao bloqueia o VALIDATE (a CHECK e >= 0);
-- e a lista de trabalho da decisao de dados descrita no cabecalho.
SELECT 'community_issues_comments_count_orphans' AS check_name,
       count(*) FILTER (WHERE comments_count > 0) AS violations,
       (array_agg(id::text)
          FILTER (WHERE comments_count > 0))[1:5] AS sample_ids
FROM public.community_issues;
