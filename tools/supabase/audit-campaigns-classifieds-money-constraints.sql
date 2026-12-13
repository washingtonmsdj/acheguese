-- Auditoria historica das CHECKs anti-NaN de dinheiro de
-- campanhas, promocoes, cupons, classificados e eventos
-- (somente leitura).
--
-- Contexto: a migration 20261212360000 criou 10 CHECKs NOT VALID
-- (2 em public.ad_campaigns, 3 em public.promotions, 1 em
-- public.menu_promotions, 2 em public.coupons, 1 em
-- public.classifieds e 1 em public.events) exigindo que nenhuma
-- coluna de dinheiro dessas tabelas seja NaN. NOT VALID protege
-- toda escrita nova, mas nao prova as linhas que ja existiam.
-- Antes de aplicar a migration 20261212370000 (VALIDATE
-- CONSTRAINT), rode esta auditoria no banco alvo (Supabase SQL
-- editor ou psql) e corrija/limpe as linhas apontadas -- valor
-- historico e decisao de dados do admin, por isso o saneamento
-- do legado e guiado por esta lista, nao automatico.
--
-- Atencao: promotions e coupons nao nasceram da linhagem de
-- migrations -- esta auditoria so roda onde as duas tabelas
-- existem. Num banco sem elas, a resposta nomeada e a da
-- migration 20261212360000 (guarda de ausencia), nao desta
-- auditoria.
--
-- Resultado: uma linha por constraint, com a quantidade de
-- linhas historicas com NaN e ate 5 ids de exemplo para a
-- correcao. violations = 0 em todas = seguro validar.
-- Nenhum dado pessoal e lido: so ids.
-- No Postgres numeric, NaN = NaN e verdadeiro (caso especial),
-- e assim que a auditoria enxerga o valor que as CHECKs >= 0
-- nao viam. Nas colunas nullable, NULL nao e violacao (a
-- propria CHECK aceita NULL). Nas colunas de coupons, se o tipo
-- real for integer, NaN nem existe e a contagem e sempre 0 --
-- a CHECK anti-NaN ali e protecao inocua declarada na migration.

SELECT constraint_name, table_name, violations, sample_ids
FROM (
  SELECT 'ad_campaigns_budget_total_not_nan' AS constraint_name,
         'public.ad_campaigns' AS table_name,
         count(*) FILTER (WHERE budget_total = 'NaN'::numeric) AS violations,
         (array_agg(id::text)
            FILTER (WHERE budget_total = 'NaN'::numeric))[1:5] AS sample_ids
  FROM public.ad_campaigns
  UNION ALL
  SELECT 'ad_campaigns_budget_spent_not_nan',
         'public.ad_campaigns',
         count(*) FILTER (WHERE budget_spent = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE budget_spent = 'NaN'::numeric))[1:5]
  FROM public.ad_campaigns
  UNION ALL
  SELECT 'promotions_discount_value_not_nan',
         'public.promotions',
         count(*) FILTER (WHERE discount_value = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE discount_value = 'NaN'::numeric))[1:5]
  FROM public.promotions
  UNION ALL
  SELECT 'promotions_min_purchase_not_nan',
         'public.promotions',
         count(*) FILTER (WHERE min_purchase = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE min_purchase = 'NaN'::numeric))[1:5]
  FROM public.promotions
  UNION ALL
  SELECT 'promotions_max_discount_not_nan',
         'public.promotions',
         count(*) FILTER (WHERE max_discount = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE max_discount = 'NaN'::numeric))[1:5]
  FROM public.promotions
  UNION ALL
  SELECT 'menu_promotions_discount_value_not_nan',
         'public.menu_promotions',
         count(*) FILTER (WHERE discount_value = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE discount_value = 'NaN'::numeric))[1:5]
  FROM public.menu_promotions
  UNION ALL
  SELECT 'coupons_usos_not_nan',
         'public.coupons',
         count(*) FILTER (WHERE usos = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE usos = 'NaN'::numeric))[1:5]
  FROM public.coupons
  UNION ALL
  SELECT 'coupons_max_usos_not_nan',
         'public.coupons',
         count(*) FILTER (WHERE max_usos = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE max_usos = 'NaN'::numeric))[1:5]
  FROM public.coupons
  UNION ALL
  SELECT 'classifieds_price_not_nan',
         'public.classifieds',
         count(*) FILTER (WHERE price = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE price = 'NaN'::numeric))[1:5]
  FROM public.classifieds
  UNION ALL
  SELECT 'events_price_not_nan',
         'public.events',
         count(*) FILTER (WHERE price = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE price = 'NaN'::numeric))[1:5]
  FROM public.events
) AS audit;
