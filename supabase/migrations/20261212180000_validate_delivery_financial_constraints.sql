-- VALIDATE das CHECKs financeiras de delivery (ondas 2026121213-17).
--
-- As 17 CHECKs nasceram NOT VALID: protegem toda escrita nova sem
-- travar o deploy por linha historica divergente, mas nao provam o
-- historico. Esta migration fecha o ciclo com VALIDATE CONSTRAINT,
-- que confere as linhas existentes e marca a constraint como
-- validada (convalidated = true) sem bloquear leitura/escrita
-- (lock SHARE UPDATE EXCLUSIVE).
--
-- Sequencia segura de deploy:
--   1. rodar tools/supabase/audit-delivery-financial-constraints.sql
--      no banco alvo (somente leitura, conta violacoes por
--      constraint e mostra ids de exemplo);
--   2. corrigir/limpar as linhas historicas apontadas;
--   3. aplicar esta migration.
--
-- Se ainda houver linha divergente, a migration falha nomeando a
-- constraint e desfaz tudo (transacao): nada fica meio-validado e a
-- protecao NOT VALID das escritas novas continua valendo ate a
-- limpeza. Constraint ausente tambem falha fechado, porque significa
-- que as migrations 2026121213-17 nao foram aplicadas neste banco.
-- Reaplicar depois de validado e no-op (convalidated ja true).

DO $$
DECLARE
  v_target RECORD;
  v_validated BOOLEAN;
BEGIN
  FOR v_target IN
    SELECT *
    FROM (VALUES
      ('public.orders', 'orders_items_total_non_negative'),
      ('public.orders', 'orders_delivery_fee_non_negative'),
      ('public.orders', 'orders_discount_total_non_negative'),
      ('public.orders', 'orders_order_total_non_negative'),
      ('public.orders', 'orders_order_total_matches_breakdown'),
      ('public.orders', 'orders_platform_fee_non_negative'),
      ('public.orders', 'orders_merchant_net_non_negative'),
      ('public.orders', 'orders_courier_amount_non_negative'),
      ('public.orders', 'orders_platform_fee_within_total'),
      ('public.orders', 'orders_merchant_net_within_total'),
      ('public.orders', 'orders_courier_amount_within_total'),
      ('public.orders', 'orders_merchant_net_consistent'),
      ('public.order_items', 'order_items_addons_total_non_negative'),
      ('public.order_items', 'order_items_line_total_matches_formula'),
      ('public.order_items', 'order_items_quantity_within_range'),
      ('public.order_items',
       'order_items_snapshot_variant_matches_unit_price'),
      ('public.order_items',
       'order_items_structured_item_matches_charged')
    ) AS targets(table_name, constraint_name)
  LOOP
    SELECT c.convalidated
      INTO v_validated
      FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.conrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
     WHERE n.nspname = split_part(v_target.table_name, '.', 1)
       AND t.relname = split_part(v_target.table_name, '.', 2)
       AND c.conname = v_target.constraint_name
       AND c.contype = 'c';

    IF NOT FOUND THEN
      RAISE EXCEPTION
        'constraint % ausente em %: aplique as migrations 2026121213-17 antes de validar',
        v_target.constraint_name, v_target.table_name;
    END IF;

    IF v_validated THEN
      CONTINUE;
    END IF;

    BEGIN
      EXECUTE format(
        'ALTER TABLE %s VALIDATE CONSTRAINT %I',
        v_target.table_name, v_target.constraint_name
      );
    EXCEPTION WHEN check_violation OR invalid_text_representation THEN
      RAISE EXCEPTION
        'linha historica viola % em %: rode tools/supabase/audit-delivery-financial-constraints.sql, corrija as linhas apontadas e reaplique esta migration',
        v_target.constraint_name, v_target.table_name;
    END;
  END LOOP;
END;
$$;
