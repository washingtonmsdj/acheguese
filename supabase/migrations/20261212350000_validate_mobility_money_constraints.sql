-- VALIDATE das CHECKs anti-NaN de dinheiro de mobilidade
-- (onda 27).
--
-- As 10 CHECKs nasceram NOT VALID na migration 20261212340000:
-- protegem toda escrita nova sem travar o deploy por linha
-- historica com NaN, mas nao provam o historico. Esta migration
-- fecha o ciclo com VALIDATE CONSTRAINT, que confere as linhas
-- existentes e marca a constraint como validada
-- (convalidated = true) sem bloquear leitura/escrita (lock SHARE
-- UPDATE EXCLUSIVE). Mesmo desenho das migrations 20261212180000
-- (delivery), 20261212200000, 20261212220000 (promotions),
-- 20261212240000 (coupons), 20261212260000 (cardapio) e
-- 20261212310000 (delivery/pizzaria).
--
-- Sequencia segura de deploy:
--   1. rodar tools/supabase/audit-mobility-money-constraints.sql
--      no banco alvo (somente leitura, conta violacoes por
--      constraint e mostra ids de exemplo);
--   2. corrigir/limpar as linhas historicas apontadas (decisao de
--      dados do admin: valor historico nao se zera por script
--      generico);
--   3. aplicar esta migration.
--
-- Se ainda houver linha divergente, a migration falha nomeando a
-- constraint e desfaz tudo (transacao): nada fica meio-validado e
-- a protecao NOT VALID das escritas novas continua valendo ate a
-- limpeza. Constraint ausente tambem falha fechado, porque
-- significa que a migration 20261212340000 nao foi aplicada neste
-- banco. Reaplicar depois de validado e no-op (convalidated ja
-- true).

DO $$
DECLARE
  v_target RECORD;
  v_validated BOOLEAN;
BEGIN
  FOR v_target IN
    SELECT *
    FROM (VALUES
      ('public.pricing_rules',
       'pricing_rules_base_fare_not_nan'),
      ('public.pricing_rules',
       'pricing_rules_price_per_km_not_nan'),
      ('public.pricing_rules',
       'pricing_rules_price_per_minute_not_nan'),
      ('public.pricing_rules',
       'pricing_rules_minimum_fare_not_nan'),
      ('public.pricing_rules',
       'pricing_rules_maximum_fare_not_nan'),
      ('public.pricing_additional_fees',
       'pricing_additional_fees_amount_not_nan'),
      ('public.mobility_price_quotes',
       'mobility_price_quotes_amount_not_nan'),
      ('public.ride_requests',
       'ride_requests_suggested_price_not_nan'),
      ('public.ride_requests',
       'ride_requests_final_price_not_nan'),
      ('public.driver_routes',
       'driver_routes_price_per_seat_not_nan')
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
        'constraint % ausente em %: aplique a migration 20261212340000 antes de validar',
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
        'linha historica viola % em %: rode tools/supabase/audit-mobility-money-constraints.sql, corrija as linhas apontadas e reaplique esta migration',
        v_target.constraint_name, v_target.table_name;
    END;
  END LOOP;
END;
$$;
