-- Auditoria historica das CHECKs anti-NaN de dinheiro de
-- mobilidade (somente leitura).
--
-- Contexto: a migration 20261212340000 criou 10 CHECKs NOT VALID
-- (5 em public.pricing_rules, 1 em pricing_additional_fees, 1 em
-- mobility_price_quotes, 2 em ride_requests e 1 em
-- driver_routes) exigindo que nenhuma coluna de dinheiro de
-- preco de corrida seja NaN. NOT VALID protege toda escrita
-- nova, mas nao prova as linhas que ja existiam. Antes de
-- aplicar a migration 20261212350000 (VALIDATE CONSTRAINT),
-- rode esta auditoria no banco alvo (Supabase SQL editor ou
-- psql) e corrija/limpe as linhas apontadas -- valor historico
-- e decisao de dados do admin, por isso o saneamento do legado
-- e guiado por esta lista, nao automatico.
--
-- Resultado: uma linha por constraint, com a quantidade de
-- linhas historicas com NaN e ate 5 ids de exemplo para a
-- correcao. violations = 0 em todas = seguro validar.
-- Nenhum dado pessoal e lido: so ids.
-- No Postgres numeric, NaN = NaN e verdadeiro (caso especial),
-- e assim que a auditoria enxerga o valor que as CHECKs >= 0
-- nao viam. Nas colunas nullable, NULL nao e violacao (a
-- propria CHECK aceita NULL).

SELECT constraint_name, table_name, violations, sample_ids
FROM (
  SELECT 'pricing_rules_base_fare_not_nan' AS constraint_name,
         'public.pricing_rules' AS table_name,
         count(*) FILTER (WHERE base_fare = 'NaN'::numeric) AS violations,
         (array_agg(id::text)
            FILTER (WHERE base_fare = 'NaN'::numeric))[1:5] AS sample_ids
  FROM public.pricing_rules
  UNION ALL
  SELECT 'pricing_rules_price_per_km_not_nan',
         'public.pricing_rules',
         count(*) FILTER (WHERE price_per_km = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE price_per_km = 'NaN'::numeric))[1:5]
  FROM public.pricing_rules
  UNION ALL
  SELECT 'pricing_rules_price_per_minute_not_nan',
         'public.pricing_rules',
         count(*) FILTER (WHERE price_per_minute = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE price_per_minute = 'NaN'::numeric))[1:5]
  FROM public.pricing_rules
  UNION ALL
  SELECT 'pricing_rules_minimum_fare_not_nan',
         'public.pricing_rules',
         count(*) FILTER (WHERE minimum_fare = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE minimum_fare = 'NaN'::numeric))[1:5]
  FROM public.pricing_rules
  UNION ALL
  SELECT 'pricing_rules_maximum_fare_not_nan',
         'public.pricing_rules',
         count(*) FILTER (WHERE maximum_fare = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE maximum_fare = 'NaN'::numeric))[1:5]
  FROM public.pricing_rules
  UNION ALL
  SELECT 'pricing_additional_fees_amount_not_nan',
         'public.pricing_additional_fees',
         count(*) FILTER (WHERE amount = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE amount = 'NaN'::numeric))[1:5]
  FROM public.pricing_additional_fees
  UNION ALL
  SELECT 'mobility_price_quotes_amount_not_nan',
         'public.mobility_price_quotes',
         count(*) FILTER (WHERE amount = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE amount = 'NaN'::numeric))[1:5]
  FROM public.mobility_price_quotes
  UNION ALL
  SELECT 'ride_requests_suggested_price_not_nan',
         'public.ride_requests',
         count(*) FILTER (WHERE suggested_price = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE suggested_price = 'NaN'::numeric))[1:5]
  FROM public.ride_requests
  UNION ALL
  SELECT 'ride_requests_final_price_not_nan',
         'public.ride_requests',
         count(*) FILTER (WHERE final_price = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE final_price = 'NaN'::numeric))[1:5]
  FROM public.ride_requests
  UNION ALL
  SELECT 'driver_routes_price_per_seat_not_nan',
         'public.driver_routes',
         count(*) FILTER (WHERE price_per_seat = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE price_per_seat = 'NaN'::numeric))[1:5]
  FROM public.driver_routes
) AS audit;
