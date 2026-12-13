-- VALIDATE das CHECKs de dinheiro de perfis de gastronomia,
-- taxas de entrega, catalogo comercial, analytics e custo de
-- IA (onda 29).
--
-- As 12 CHECKs nasceram NOT VALID na migration 20261212420000:
-- protegem toda escrita nova sem travar o deploy por linha
-- historica suja, mas nao provam o historico. Esta migration
-- fecha o ciclo com VALIDATE CONSTRAINT, que confere as linhas
-- existentes e marca a constraint como validada
-- (convalidated = true) sem bloquear leitura/escrita (lock
-- SHARE UPDATE EXCLUSIVE). Mesmo desenho das migrations
-- 20261212180000 (delivery), 20261212200000, 20261212220000
-- (promotions), 20261212240000 (coupons), 20261212260000
-- (cardapio), 20261212310000 (delivery/pizzaria), 20261212350000
-- (mobilidade) e 20261212370000 (campanhas/classificados).
--
-- Sequencia segura de deploy:
--   1. rodar
--      tools/supabase/audit-profiles-catalog-analytics-money-constraints.sql
--      no banco alvo (somente leitura, conta violacoes por
--      constraint e mostra ids de exemplo);
--   2. corrigir/limpar as linhas historicas apontadas (decisao
--      de dados do admin: valor historico nao se zera por
--      script generico);
--   3. aplicar esta migration.
--
-- Se ainda houver linha divergente, a migration falha nomeando
-- a constraint e desfaz tudo (transacao): nada fica
-- meio-validado e a protecao NOT VALID das escritas novas
-- continua valendo ate a limpeza. Constraint ausente tambem
-- falha fechado, porque significa que a migration
-- 20261212420000 nao foi aplicada neste banco. Reaplicar depois
-- de validado e no-op (convalidated ja true).

DO $$
DECLARE
  v_target RECORD;
  v_validated BOOLEAN;
BEGIN
  FOR v_target IN
    SELECT *
    FROM (VALUES
      ('public.delivery_areas',
       'delivery_areas_delivery_fee_not_nan'),
      ('public.delivery_areas',
       'delivery_areas_minimum_order_value_not_nan'),
      ('public.delivery_neighborhoods',
       'delivery_neighborhoods_custom_delivery_fee_not_nan'),
      ('public.delivery_neighborhoods',
       'delivery_neighborhoods_custom_minimum_order_not_nan'),
      ('public.gastronomy_profiles',
       'gastronomy_profiles_delivery_fee_money_valid'),
      ('public.gastronomy_profiles',
       'gastronomy_profiles_minimum_order_money_valid'),
      ('public.business_products',
       'business_products_preco_money_valid'),
      ('public.business_products',
       'business_products_preco_promocional_money_valid'),
      ('public.business_services',
       'business_services_price_money_valid'),
      ('public.analytics_daily_metrics',
       'analytics_daily_metrics_total_order_value_money_valid'),
      ('public.analytics_daily_metrics',
       'analytics_daily_metrics_total_delivery_fees_money_valid'),
      ('public.ai_usage_log',
       'ai_usage_log_cost_estimate_money_valid')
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
        'constraint % ausente em %: aplique a migration 20261212420000 antes de validar',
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
        'linha historica viola % em %: rode tools/supabase/audit-profiles-catalog-analytics-money-constraints.sql, corrija as linhas apontadas e reaplique esta migration',
        v_target.constraint_name, v_target.table_name;
    END;
  END LOOP;
END;
$$;
