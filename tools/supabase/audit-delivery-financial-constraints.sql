-- Auditoria historica das CHECKs financeiras de delivery (somente leitura).
--
-- Contexto: as migrations 20261212130000-20261212170000 criaram 17
-- CHECKs NOT VALID em public.orders (12) e public.order_items (5).
-- NOT VALID protege toda escrita nova, mas nao prova as linhas que ja
-- existiam. Antes de aplicar a migration 20261212180000
-- (VALIDATE CONSTRAINT), rode esta auditoria no banco alvo
-- (Supabase SQL editor ou psql) e corrija/limpe as linhas apontadas.
--
-- Resultado: uma linha por constraint, com a quantidade de linhas
-- historicas que violam a regra e ate 5 ids de exemplo para a
-- correcao. violations = 0 em todas = seguro validar.
-- Nenhum dado pessoal e lido: so ids e valores financeiros da regra.
-- Os predicados espelham as CHECKs; nos snapshots o cast numerico e
-- protegido por jsonb_typeof para a auditoria nao quebrar justamente
-- na linha suja que ela existe para encontrar (ex.: base_unit_price
-- gravado como texto).

WITH order_violations AS (
  SELECT
    id,
    coalesce(items_total < 0, false)
      AS orders_items_total_non_negative,
    coalesce(delivery_fee < 0, false)
      AS orders_delivery_fee_non_negative,
    coalesce(discount_total < 0, false)
      AS orders_discount_total_non_negative,
    coalesce(order_total < 0, false)
      AS orders_order_total_non_negative,
    coalesce(
      order_total <> items_total + delivery_fee - discount_total, false)
      AS orders_order_total_matches_breakdown,
    coalesce(platform_fee_amount < 0, false)
      AS orders_platform_fee_non_negative,
    coalesce(merchant_net_amount < 0, false)
      AS orders_merchant_net_non_negative,
    coalesce(courier_amount < 0, false)
      AS orders_courier_amount_non_negative,
    coalesce(platform_fee_amount > order_total, false)
      AS orders_platform_fee_within_total,
    coalesce(merchant_net_amount > order_total, false)
      AS orders_merchant_net_within_total,
    coalesce(courier_amount > order_total, false)
      AS orders_courier_amount_within_total,
    coalesce(
      merchant_net_amount
        <> order_total - platform_fee_amount - courier_amount, false)
      AS orders_merchant_net_consistent
  FROM public.orders
),
item_violations AS (
  SELECT
    id,
    coalesce(addons_total < 0, false)
      AS order_items_addons_total_non_negative,
    coalesce(
      line_total <> quantity * unit_price + addons_total, false)
      AS order_items_line_total_matches_formula,
    coalesce(quantity < 1 OR quantity > 1000, false)
      AS order_items_quantity_within_range,
    (
      CASE
        WHEN item_snapshot ? 'variant'
             AND jsonb_typeof(item_snapshot->'variant') = 'object'
          THEN (
            jsonb_typeof(item_snapshot->'base_unit_price') = 'number'
            AND coalesce(trim(item_snapshot->'variant'->>'name'), '') <> ''
            AND jsonb_typeof(
                  item_snapshot->'variant'->'price_adjustment') = 'number'
            AND (CASE
                   WHEN jsonb_typeof(item_snapshot->'base_unit_price')
                        = 'number'
                     THEN (item_snapshot->>'base_unit_price')::DECIMAL
                 END) >= 0
            AND (CASE
                   WHEN jsonb_typeof(item_snapshot->'base_unit_price')
                        = 'number'
                     THEN (item_snapshot->>'base_unit_price')::DECIMAL
                 END)
                + (CASE
                     WHEN jsonb_typeof(
                            item_snapshot->'variant'->'price_adjustment')
                          = 'number'
                       THEN (item_snapshot->'variant'
                               ->>'price_adjustment')::DECIMAL
                   END)
                = unit_price
          ) IS NOT TRUE
        WHEN item_snapshot ? 'base_unit_price'
             AND jsonb_typeof(item_snapshot->'base_unit_price') <> 'null'
          THEN (
            jsonb_typeof(item_snapshot->'base_unit_price') = 'number'
            AND (CASE
                   WHEN jsonb_typeof(item_snapshot->'base_unit_price')
                        = 'number'
                     THEN (item_snapshot->>'base_unit_price')::DECIMAL
                 END) >= 0
            AND (CASE
                   WHEN jsonb_typeof(item_snapshot->'base_unit_price')
                        = 'number'
                     THEN (item_snapshot->>'base_unit_price')::DECIMAL
                 END) = unit_price
          ) IS NOT TRUE
        ELSE false
      END
    ) AS order_items_snapshot_variant_matches_unit_price,
    (
      CASE
        WHEN NOT (item_snapshot ? 'structured_item')
             OR jsonb_typeof(item_snapshot->'structured_item') = 'null'
          THEN false
        WHEN jsonb_typeof(item_snapshot->'structured_item') <> 'object'
             OR item_snapshot->'structured_item'->>'kind'
                  IS DISTINCT FROM 'pizza'
             OR jsonb_typeof(
                  item_snapshot->'structured_item'->'snapshot')
                  <> 'object'
             OR jsonb_typeof(
                  item_snapshot->'structured_item'->'price_breakdown')
                  <> 'object'
          THEN true
        ELSE (
          (CASE
             WHEN jsonb_typeof(item_snapshot->'structured_item'
                                 ->'snapshot'->'unit_price') = 'number'
               THEN (item_snapshot->'structured_item'->'snapshot'
                       ->>'unit_price')::DECIMAL
           END) = unit_price
          AND (CASE
                 WHEN jsonb_typeof(item_snapshot->'structured_item'
                                     ->'snapshot'->'line_total') = 'number'
                   THEN (item_snapshot->'structured_item'->'snapshot'
                           ->>'line_total')::DECIMAL
               END) = line_total
          AND (CASE
                 WHEN jsonb_typeof(item_snapshot->'structured_item'
                                     ->'snapshot'->'quantity') = 'number'
                   THEN (item_snapshot->'structured_item'->'snapshot'
                           ->>'quantity')::DECIMAL
               END) = quantity
          AND (CASE
                 WHEN jsonb_typeof(item_snapshot->'structured_item'
                                     ->'price_breakdown'->'unit_price')
                      = 'number'
                   THEN (item_snapshot->'structured_item'
                           ->'price_breakdown'->>'unit_price')::DECIMAL
               END) = unit_price
          AND (CASE
                 WHEN jsonb_typeof(item_snapshot->'structured_item'
                                     ->'price_breakdown'->'line_total')
                      = 'number'
                   THEN (item_snapshot->'structured_item'
                           ->'price_breakdown'->>'line_total')::DECIMAL
               END) = line_total
          AND (CASE
                 WHEN jsonb_typeof(item_snapshot->'structured_item'
                                     ->'price_breakdown'->'addons_total')
                      = 'number'
                   THEN (item_snapshot->'structured_item'
                           ->'price_breakdown'->>'addons_total')::DECIMAL
               END) = addons_total
          AND (CASE
                 WHEN jsonb_typeof(item_snapshot->'structured_item'
                                     ->'price_breakdown'->'size_price')
                      = 'number'
                   THEN (item_snapshot->'structured_item'
                           ->'price_breakdown'->>'size_price')::DECIMAL
               END)
              + (CASE
                   WHEN jsonb_typeof(item_snapshot->'structured_item'
                                       ->'price_breakdown'->'flavor_price')
                        = 'number'
                     THEN (item_snapshot->'structured_item'
                             ->'price_breakdown'->>'flavor_price')::DECIMAL
                 END)
              + (CASE
                   WHEN jsonb_typeof(item_snapshot->'structured_item'
                                       ->'price_breakdown'->'dough_price')
                        = 'number'
                     THEN (item_snapshot->'structured_item'
                             ->'price_breakdown'->>'dough_price')::DECIMAL
                 END)
              + (CASE
                   WHEN jsonb_typeof(item_snapshot->'structured_item'
                                       ->'price_breakdown'->'edge_price')
                        = 'number'
                     THEN (item_snapshot->'structured_item'
                             ->'price_breakdown'->>'edge_price')::DECIMAL
                 END)
              = unit_price
        ) IS NOT TRUE
      END
    ) AS order_items_structured_item_matches_charged
  FROM public.order_items
)
SELECT constraint_name, table_name, violations, sample_ids
FROM (
  SELECT 'orders_items_total_non_negative' AS constraint_name,
         'public.orders' AS table_name,
         count(*) FILTER (WHERE orders_items_total_non_negative)
           AS violations,
         (array_agg(id::text)
            FILTER (WHERE orders_items_total_non_negative))[1:5]
           AS sample_ids
  FROM order_violations
  UNION ALL
  SELECT 'orders_delivery_fee_non_negative', 'public.orders',
         count(*) FILTER (WHERE orders_delivery_fee_non_negative),
         (array_agg(id::text)
            FILTER (WHERE orders_delivery_fee_non_negative))[1:5]
  FROM order_violations
  UNION ALL
  SELECT 'orders_discount_total_non_negative', 'public.orders',
         count(*) FILTER (WHERE orders_discount_total_non_negative),
         (array_agg(id::text)
            FILTER (WHERE orders_discount_total_non_negative))[1:5]
  FROM order_violations
  UNION ALL
  SELECT 'orders_order_total_non_negative', 'public.orders',
         count(*) FILTER (WHERE orders_order_total_non_negative),
         (array_agg(id::text)
            FILTER (WHERE orders_order_total_non_negative))[1:5]
  FROM order_violations
  UNION ALL
  SELECT 'orders_order_total_matches_breakdown', 'public.orders',
         count(*) FILTER (WHERE orders_order_total_matches_breakdown),
         (array_agg(id::text)
            FILTER (WHERE orders_order_total_matches_breakdown))[1:5]
  FROM order_violations
  UNION ALL
  SELECT 'orders_platform_fee_non_negative', 'public.orders',
         count(*) FILTER (WHERE orders_platform_fee_non_negative),
         (array_agg(id::text)
            FILTER (WHERE orders_platform_fee_non_negative))[1:5]
  FROM order_violations
  UNION ALL
  SELECT 'orders_merchant_net_non_negative', 'public.orders',
         count(*) FILTER (WHERE orders_merchant_net_non_negative),
         (array_agg(id::text)
            FILTER (WHERE orders_merchant_net_non_negative))[1:5]
  FROM order_violations
  UNION ALL
  SELECT 'orders_courier_amount_non_negative', 'public.orders',
         count(*) FILTER (WHERE orders_courier_amount_non_negative),
         (array_agg(id::text)
            FILTER (WHERE orders_courier_amount_non_negative))[1:5]
  FROM order_violations
  UNION ALL
  SELECT 'orders_platform_fee_within_total', 'public.orders',
         count(*) FILTER (WHERE orders_platform_fee_within_total),
         (array_agg(id::text)
            FILTER (WHERE orders_platform_fee_within_total))[1:5]
  FROM order_violations
  UNION ALL
  SELECT 'orders_merchant_net_within_total', 'public.orders',
         count(*) FILTER (WHERE orders_merchant_net_within_total),
         (array_agg(id::text)
            FILTER (WHERE orders_merchant_net_within_total))[1:5]
  FROM order_violations
  UNION ALL
  SELECT 'orders_courier_amount_within_total', 'public.orders',
         count(*) FILTER (WHERE orders_courier_amount_within_total),
         (array_agg(id::text)
            FILTER (WHERE orders_courier_amount_within_total))[1:5]
  FROM order_violations
  UNION ALL
  SELECT 'orders_merchant_net_consistent', 'public.orders',
         count(*) FILTER (WHERE orders_merchant_net_consistent),
         (array_agg(id::text)
            FILTER (WHERE orders_merchant_net_consistent))[1:5]
  FROM order_violations
  UNION ALL
  SELECT 'order_items_addons_total_non_negative', 'public.order_items',
         count(*) FILTER (WHERE order_items_addons_total_non_negative),
         (array_agg(id::text)
            FILTER (WHERE order_items_addons_total_non_negative))[1:5]
  FROM item_violations
  UNION ALL
  SELECT 'order_items_line_total_matches_formula', 'public.order_items',
         count(*) FILTER (WHERE order_items_line_total_matches_formula),
         (array_agg(id::text)
            FILTER (WHERE order_items_line_total_matches_formula))[1:5]
  FROM item_violations
  UNION ALL
  SELECT 'order_items_quantity_within_range', 'public.order_items',
         count(*) FILTER (WHERE order_items_quantity_within_range),
         (array_agg(id::text)
            FILTER (WHERE order_items_quantity_within_range))[1:5]
  FROM item_violations
  UNION ALL
  SELECT 'order_items_snapshot_variant_matches_unit_price',
         'public.order_items',
         count(*) FILTER (
           WHERE order_items_snapshot_variant_matches_unit_price),
         (array_agg(id::text) FILTER (
           WHERE order_items_snapshot_variant_matches_unit_price))[1:5]
  FROM item_violations
  UNION ALL
  SELECT 'order_items_structured_item_matches_charged',
         'public.order_items',
         count(*) FILTER (
           WHERE order_items_structured_item_matches_charged),
         (array_agg(id::text) FILTER (
           WHERE order_items_structured_item_matches_charged))[1:5]
  FROM item_violations
) AS audit
ORDER BY violations DESC, constraint_name;
