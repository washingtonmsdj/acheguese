-- Auditoria historica das CHECKs de dinheiro de promotions
-- (somente leitura).
--
-- Contexto: a migration 20261212210000 criou 5 CHECKs NOT VALID em
-- public.promotions (desconto, percentual, compra minima, desconto
-- maximo e uso dentro do limite). NOT VALID protege toda escrita
-- nova, mas nao prova as linhas que ja existiam. Antes de aplicar a
-- migration 20261212220000 (VALIDATE CONSTRAINT), rode esta
-- auditoria no banco alvo (Supabase SQL editor ou psql) e
-- corrija/limpe as linhas apontadas -- desconto e limite de
-- promocao sao decisao de dados do admin, por isso o saneamento do
-- legado e guiado por esta lista, nao automatico.
--
-- Pre-condicao honesta: a tabela promotions nao nasceu da linhagem
-- de migrations; se ela nao existir neste banco, esta auditoria
-- falha com "relation does not exist" -- e esse o sinal de que o
-- ambiente nao tem a tabela (cria-la e decisao separada do admin).
--
-- Resultado: uma linha por constraint, com a quantidade de linhas
-- historicas que violam a regra e ate 5 ids de exemplo para a
-- correcao. violations = 0 em todas = seguro validar.
-- Nenhum dado pessoal e lido: so ids e valores financeiros da regra.
-- Os predicados espelham as CHECKs (NULL em coluna nullable nao
-- viola, igual a CHECK).

SELECT constraint_name, table_name, violations, sample_ids
FROM (
  SELECT 'promotions_discount_value_non_negative' AS constraint_name,
         'public.promotions' AS table_name,
         count(*) FILTER (WHERE discount_value < 0) AS violations,
         (array_agg(id::text)
            FILTER (WHERE discount_value < 0))[1:5] AS sample_ids
  FROM public.promotions
  UNION ALL
  SELECT 'promotions_percentage_discount_within_100',
         'public.promotions',
         count(*) FILTER (WHERE type = 'percentage' AND discount_value > 100),
         (array_agg(id::text)
            FILTER (WHERE type = 'percentage' AND discount_value > 100))[1:5]
  FROM public.promotions
  UNION ALL
  SELECT 'promotions_min_purchase_non_negative',
         'public.promotions',
         count(*) FILTER (WHERE min_purchase < 0),
         (array_agg(id::text)
            FILTER (WHERE min_purchase < 0))[1:5]
  FROM public.promotions
  UNION ALL
  SELECT 'promotions_max_discount_non_negative',
         'public.promotions',
         count(*) FILTER (WHERE max_discount < 0),
         (array_agg(id::text)
            FILTER (WHERE max_discount < 0))[1:5]
  FROM public.promotions
  UNION ALL
  SELECT 'promotions_usage_count_within_limit',
         'public.promotions',
         count(*) FILTER (WHERE usage_limit IS NOT NULL AND usage_count > usage_limit),
         (array_agg(id::text)
            FILTER (WHERE usage_limit IS NOT NULL AND usage_count > usage_limit))[1:5]
  FROM public.promotions
) AS audit;
