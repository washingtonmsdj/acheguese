-- Auditoria historica das CHECKs de dinheiro de perfis de
-- gastronomia, taxas de entrega, catalogo comercial, analytics
-- e custo de IA (somente leitura).
--
-- Contexto: a migration 20261212420000 criou 12 CHECKs NOT
-- VALID (4 anti-NaN em delivery_areas/delivery_neighborhoods,
-- que ja tinham >= 0, e 8 de dinheiro valido -- >= 0 e
-- anti-NaN -- em gastronomy_profiles, business_products,
-- business_services, analytics_daily_metrics e ai_usage_log,
-- que nao tinham CHECK nenhuma). NOT VALID protege toda
-- escrita nova, mas nao prova as linhas que ja existiam.
-- Antes de aplicar a migration 20261212430000 (VALIDATE
-- CONSTRAINT), rode esta auditoria no banco alvo (Supabase SQL
-- editor ou psql) e corrija/limpe as linhas apontadas --
-- valor historico e decisao de dados do admin, por isso o
-- saneamento do legado e guiado por esta lista, nao
-- automatico.
--
-- Resultado: uma linha por constraint, com a quantidade de
-- linhas historicas em violacao e ate 5 ids de exemplo para a
-- correcao. violations = 0 em todas = seguro validar.
-- Nenhum dado pessoal e lido: so ids.
-- No Postgres numeric, NaN = NaN e verdadeiro (caso especial),
-- e assim que a auditoria enxerga o valor que as CHECKs >= 0
-- nao viam. Nas constraints *_not_nan a violacao e so o NaN
-- (o >= 0 ja era exigido pela CHECK de nascimento); nas
-- *_money_valid a violacao e NaN ou negativo. Nas colunas
-- nullable, NULL nao e violacao (a propria CHECK aceita NULL).

SELECT constraint_name, table_name, violations, sample_ids
FROM (
  SELECT 'delivery_areas_delivery_fee_not_nan' AS constraint_name,
         'public.delivery_areas' AS table_name,
         count(*) FILTER (WHERE delivery_fee = 'NaN'::numeric) AS violations,
         (array_agg(id::text)
            FILTER (WHERE delivery_fee = 'NaN'::numeric))[1:5] AS sample_ids
  FROM public.delivery_areas
  UNION ALL
  SELECT 'delivery_areas_minimum_order_value_not_nan',
         'public.delivery_areas',
         count(*) FILTER (WHERE minimum_order_value = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE minimum_order_value = 'NaN'::numeric))[1:5]
  FROM public.delivery_areas
  UNION ALL
  SELECT 'delivery_neighborhoods_custom_delivery_fee_not_nan',
         'public.delivery_neighborhoods',
         count(*) FILTER (WHERE custom_delivery_fee = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE custom_delivery_fee = 'NaN'::numeric))[1:5]
  FROM public.delivery_neighborhoods
  UNION ALL
  SELECT 'delivery_neighborhoods_custom_minimum_order_not_nan',
         'public.delivery_neighborhoods',
         count(*) FILTER (WHERE custom_minimum_order = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE custom_minimum_order = 'NaN'::numeric))[1:5]
  FROM public.delivery_neighborhoods
  UNION ALL
  SELECT 'gastronomy_profiles_delivery_fee_money_valid',
         'public.gastronomy_profiles',
         count(*) FILTER (WHERE delivery_fee = 'NaN'::numeric
                             OR delivery_fee < 0),
         (array_agg(id::text)
            FILTER (WHERE delivery_fee = 'NaN'::numeric
                       OR delivery_fee < 0))[1:5]
  FROM public.gastronomy_profiles
  UNION ALL
  SELECT 'gastronomy_profiles_minimum_order_money_valid',
         'public.gastronomy_profiles',
         count(*) FILTER (WHERE minimum_order = 'NaN'::numeric
                             OR minimum_order < 0),
         (array_agg(id::text)
            FILTER (WHERE minimum_order = 'NaN'::numeric
                       OR minimum_order < 0))[1:5]
  FROM public.gastronomy_profiles
  UNION ALL
  SELECT 'business_products_preco_money_valid',
         'public.business_products',
         count(*) FILTER (WHERE preco = 'NaN'::numeric
                             OR preco < 0),
         (array_agg(id::text)
            FILTER (WHERE preco = 'NaN'::numeric
                       OR preco < 0))[1:5]
  FROM public.business_products
  UNION ALL
  SELECT 'business_products_preco_promocional_money_valid',
         'public.business_products',
         count(*) FILTER (WHERE preco_promocional = 'NaN'::numeric
                             OR preco_promocional < 0),
         (array_agg(id::text)
            FILTER (WHERE preco_promocional = 'NaN'::numeric
                       OR preco_promocional < 0))[1:5]
  FROM public.business_products
  UNION ALL
  SELECT 'business_services_price_money_valid',
         'public.business_services',
         count(*) FILTER (WHERE price = 'NaN'::numeric
                             OR price < 0),
         (array_agg(id::text)
            FILTER (WHERE price = 'NaN'::numeric
                       OR price < 0))[1:5]
  FROM public.business_services
  UNION ALL
  SELECT 'analytics_daily_metrics_total_order_value_money_valid',
         'public.analytics_daily_metrics',
         count(*) FILTER (WHERE total_order_value = 'NaN'::numeric
                             OR total_order_value < 0),
         (array_agg(id::text)
            FILTER (WHERE total_order_value = 'NaN'::numeric
                       OR total_order_value < 0))[1:5]
  FROM public.analytics_daily_metrics
  UNION ALL
  SELECT 'analytics_daily_metrics_total_delivery_fees_money_valid',
         'public.analytics_daily_metrics',
         count(*) FILTER (WHERE total_delivery_fees = 'NaN'::numeric
                             OR total_delivery_fees < 0),
         (array_agg(id::text)
            FILTER (WHERE total_delivery_fees = 'NaN'::numeric
                       OR total_delivery_fees < 0))[1:5]
  FROM public.analytics_daily_metrics
  UNION ALL
  SELECT 'ai_usage_log_cost_estimate_money_valid',
         'public.ai_usage_log',
         count(*) FILTER (WHERE cost_estimate = 'NaN'::numeric
                             OR cost_estimate < 0),
         (array_agg(id::text)
            FILTER (WHERE cost_estimate = 'NaN'::numeric
                       OR cost_estimate < 0))[1:5]
  FROM public.ai_usage_log
) AS audit
ORDER BY table_name, constraint_name;
