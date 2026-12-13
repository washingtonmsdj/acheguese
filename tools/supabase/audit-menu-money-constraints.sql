-- Auditoria historica das CHECKs anti-NaN de dinheiro de cardapio
-- (somente leitura).
--
-- Contexto: a migration 20261212250000 criou 3 CHECKs NOT VALID
-- (menu_items.base_price, menu_item_addons.price e
-- menu_item_variants.price_adjustment diferentes de NaN). NOT
-- VALID protege toda escrita nova, mas nao prova as linhas que ja
-- existiam. Antes de aplicar a migration 20261212260000 (VALIDATE
-- CONSTRAINT), rode esta auditoria no banco alvo (Supabase SQL
-- editor ou psql) e corrija/limpe as linhas apontadas -- preco
-- historico e decisao de dados do admin/empresa, por isso o
-- saneamento do legado e guiado por esta lista, nao automatico.
--
-- Resultado: uma linha por constraint, com a quantidade de linhas
-- historicas com NaN e ate 5 ids de exemplo para a correcao.
-- violations = 0 em todas = seguro validar.
-- Nenhum dado pessoal e lido: so ids.
-- No Postgres numeric, NaN = NaN e verdadeiro (caso especial), e
-- assim que a auditoria enxerga o valor que a CHECK >= 0 nao via.

SELECT constraint_name, table_name, violations, sample_ids
FROM (
  SELECT 'menu_items_base_price_not_nan' AS constraint_name,
         'public.menu_items' AS table_name,
         count(*) FILTER (WHERE base_price = 'NaN'::numeric) AS violations,
         (array_agg(id::text)
            FILTER (WHERE base_price = 'NaN'::numeric))[1:5] AS sample_ids
  FROM public.menu_items
  UNION ALL
  SELECT 'menu_item_addons_price_not_nan',
         'public.menu_item_addons',
         count(*) FILTER (WHERE price = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE price = 'NaN'::numeric))[1:5]
  FROM public.menu_item_addons
  UNION ALL
  SELECT 'menu_item_variants_price_adjustment_not_nan',
         'public.menu_item_variants',
         count(*) FILTER (WHERE price_adjustment = 'NaN'::numeric),
         (array_agg(id::text)
            FILTER (WHERE price_adjustment = 'NaN'::numeric))[1:5]
  FROM public.menu_item_variants
) AS audit;
