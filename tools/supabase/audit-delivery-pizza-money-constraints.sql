-- Auditoria historica das CHECKs anti-NaN de dinheiro de delivery
-- e pizzaria (somente leitura).
--
-- Contexto: a migration 20261212300000 criou 14 CHECKs NOT VALID
-- (7 em public.orders, 3 em public.order_items e 4 nas tabelas de
-- pizzaria) exigindo que nenhuma coluna de dinheiro seja NaN. NOT
-- VALID protege toda escrita nova, mas nao prova as linhas que ja
-- existiam. Antes de aplicar a migration 20261212310000 (VALIDATE
-- CONSTRAINT), rode esta auditoria no banco alvo (Supabase SQL
-- editor ou psql) e corrija/limpe as linhas apontadas -- valor
-- historico e decisao de dados do admin/empresa, por isso o
-- saneamento do legado e guiado por esta lista, nao automatico.
--
-- Resultado: uma linha por constraint, com a quantidade de linhas
-- historicas com NaN e ate 5 ids de exemplo para a correcao.
-- violations = 0 em todas = seguro validar.
-- Nenhum dado pessoal e lido: so ids.
-- No Postgres numeric, NaN = NaN e verdadeiro (caso especial), e
-- assim que a auditoria enxerga o valor que as CHECKs >= 0 nao
-- viam. Nas colunas nullable de orders, NULL nao e violacao (a
-- propria CHECK aceita NULL).

SELECT constraint_name, table_name, violations, sample_ids
FROM (
  SELECT 'orders_items_total_not_nan' AS constraint_name,
         'public.orders' AS table_name,
         count(*) FILTER (WHERE items_total = 'NaN'::numeric) AS violations,
         (array_agg(id::text)
            FILTER (WHERE items_total = 'NaN'::numeric))[1:5] AS sample_ids
  FROM public.orders
  UNION ALL
  SELECT 'orders_delivery_fee_not_nan',
         'public.orders',
         count(*) FILTER (WHERE delivery_fee = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE delivery_fee = 'NaN'::numeric))[1:5]
  FROM public.orders
  UNION ALL
  SELECT 'orders_discount_total_not_nan',
         'public.orders',
         count(*) FILTER (WHERE discount_total = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE discount_total = 'NaN'::numeric))[1:5]
  FROM public.orders
  UNION ALL
  SELECT 'orders_order_total_not_nan',
         'public.orders',
         count(*) FILTER (WHERE order_total = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE order_total = 'NaN'::numeric))[1:5]
  FROM public.orders
  UNION ALL
  SELECT 'orders_platform_fee_amount_not_nan',
         'public.orders',
         count(*) FILTER (WHERE platform_fee_amount = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE platform_fee_amount = 'NaN'::numeric))[1:5]
  FROM public.orders
  UNION ALL
  SELECT 'orders_merchant_net_amount_not_nan',
         'public.orders',
         count(*) FILTER (WHERE merchant_net_amount = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE merchant_net_amount = 'NaN'::numeric))[1:5]
  FROM public.orders
  UNION ALL
  SELECT 'orders_courier_amount_not_nan',
         'public.orders',
         count(*) FILTER (WHERE courier_amount = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE courier_amount = 'NaN'::numeric))[1:5]
  FROM public.orders
  UNION ALL
  SELECT 'order_items_unit_price_not_nan',
         'public.order_items',
         count(*) FILTER (WHERE unit_price = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE unit_price = 'NaN'::numeric))[1:5]
  FROM public.order_items
  UNION ALL
  SELECT 'order_items_addons_total_not_nan',
         'public.order_items',
         count(*) FILTER (WHERE addons_total = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE addons_total = 'NaN'::numeric))[1:5]
  FROM public.order_items
  UNION ALL
  SELECT 'order_items_line_total_not_nan',
         'public.order_items',
         count(*) FILTER (WHERE line_total = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE line_total = 'NaN'::numeric))[1:5]
  FROM public.order_items
  UNION ALL
  SELECT 'pizza_sizes_base_price_not_nan',
         'public.pizza_sizes',
         count(*) FILTER (WHERE base_price = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE base_price = 'NaN'::numeric))[1:5]
  FROM public.pizza_sizes
  UNION ALL
  SELECT 'pizza_flavors_base_price_not_nan',
         'public.pizza_flavors',
         count(*) FILTER (WHERE base_price = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE base_price = 'NaN'::numeric))[1:5]
  FROM public.pizza_flavors
  UNION ALL
  SELECT 'pizza_edges_price_not_nan',
         'public.pizza_edges',
         count(*) FILTER (WHERE price = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE price = 'NaN'::numeric))[1:5]
  FROM public.pizza_edges
  UNION ALL
  SELECT 'pizza_doughs_price_adjustment_not_nan',
         'public.pizza_doughs',
         count(*) FILTER (WHERE price_adjustment = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE price_adjustment = 'NaN'::numeric))[1:5]
  FROM public.pizza_doughs
) AS audit;
