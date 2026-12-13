-- Auditoria historica das CHECKs de dinheiro fora de delivery
-- (somente leitura).
--
-- Contexto: a migration 20261212190000 criou 5 CHECKs NOT VALID em
-- public.billing_plans, public.catalog_pricing_policy,
-- public.user_subscriptions e public.ad_campaigns. NOT VALID protege
-- toda escrita nova, mas nao prova as linhas que ja existiam. Antes
-- de aplicar a migration 20261212200000 (VALIDATE CONSTRAINT), rode
-- esta auditoria no banco alvo (Supabase SQL editor ou psql) e
-- corrija/limpe as linhas apontadas -- preco de plano/catalogo e
-- orcamento de campanha sao decisao de dados do admin, por isso o
-- saneamento do legado e guiado por esta lista, nao automatico.
--
-- Resultado: uma linha por constraint, com a quantidade de linhas
-- historicas que violam a regra e ate 5 ids de exemplo para a
-- correcao. violations = 0 em todas = seguro validar.
-- Nenhum dado pessoal e lido: so ids e valores financeiros da regra.
-- Os predicados espelham as CHECKs (NULL em coluna nullable nao
-- viola, igual a CHECK).

SELECT constraint_name, table_name, violations, sample_ids
FROM (
  SELECT 'billing_plans_price_cents_non_negative' AS constraint_name,
         'public.billing_plans' AS table_name,
         count(*) FILTER (WHERE price_cents < 0) AS violations,
         (array_agg(id::text)
            FILTER (WHERE price_cents < 0))[1:5] AS sample_ids
  FROM public.billing_plans
  UNION ALL
  SELECT 'catalog_pricing_policy_price_cents_non_negative',
         'public.catalog_pricing_policy',
         count(*) FILTER (WHERE price_cents < 0),
         (array_agg(id::text)
            FILTER (WHERE price_cents < 0))[1:5]
  FROM public.catalog_pricing_policy
  UNION ALL
  SELECT 'catalog_pricing_policy_setup_fee_cents_non_negative',
         'public.catalog_pricing_policy',
         count(*) FILTER (WHERE setup_fee_cents < 0),
         (array_agg(id::text)
            FILTER (WHERE setup_fee_cents < 0))[1:5]
  FROM public.catalog_pricing_policy
  UNION ALL
  SELECT 'user_subscriptions_price_cents_non_negative',
         'public.user_subscriptions',
         count(*) FILTER (WHERE price_cents < 0),
         (array_agg(id::text)
            FILTER (WHERE price_cents < 0))[1:5]
  FROM public.user_subscriptions
  UNION ALL
  SELECT 'ad_campaigns_budget_spent_within_total',
         'public.ad_campaigns',
         count(*) FILTER (WHERE budget_spent > budget_total),
         (array_agg(id::text)
            FILTER (WHERE budget_spent > budget_total))[1:5]
  FROM public.ad_campaigns
) AS audit;
