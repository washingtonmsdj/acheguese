-- VALIDATE das CHECKs anti-NaN de dinheiro de campanhas,
-- promocoes, cupons, classificados e eventos (onda 28).
--
-- As 10 CHECKs nasceram NOT VALID na migration 20261212360000:
-- protegem toda escrita nova sem travar o deploy por linha
-- historica com NaN, mas nao provam o historico. Esta migration
-- fecha o ciclo com VALIDATE CONSTRAINT, que confere as linhas
-- existentes e marca a constraint como validada
-- (convalidated = true) sem bloquear leitura/escrita (lock SHARE
-- UPDATE EXCLUSIVE). Mesmo desenho das migrations 20261212180000
-- (delivery), 20261212200000, 20261212220000 (promotions),
-- 20261212240000 (coupons), 20261212260000 (cardapio),
-- 20261212310000 (delivery/pizzaria) e 20261212350000
-- (mobilidade).
--
-- Sequencia segura de deploy:
--   1. rodar
--      tools/supabase/audit-campaigns-classifieds-money-constraints.sql
--      no banco alvo (somente leitura, conta violacoes por
--      constraint e mostra ids de exemplo; so roda onde
--      promotions/coupons existem);
--   2. corrigir/limpar as linhas historicas apontadas (decisao de
--      dados do admin: valor historico nao se zera por script
--      generico);
--   3. aplicar esta migration.
--
-- Se ainda houver linha divergente, a migration falha nomeando a
-- constraint e desfaz tudo (transacao): nada fica meio-validado e
-- a protecao NOT VALID das escritas novas continua valendo ate a
-- limpeza. Constraint ausente tambem falha fechado, porque
-- significa que a migration 20261212360000 nao foi aplicada neste
-- banco. Tabela ausente (promotions em producao, medido em
-- 26/12/2026) e pulada com aviso. Reaplicar depois de validado e
-- no-op (convalidated ja true).

DO $$
DECLARE
  v_target RECORD;
  v_validated BOOLEAN;
BEGIN
  FOR v_target IN
    SELECT *
    FROM (VALUES
      ('public.ad_campaigns',
       'ad_campaigns_budget_total_not_nan'),
      ('public.ad_campaigns',
       'ad_campaigns_budget_spent_not_nan'),
      ('public.promotions',
       'promotions_discount_value_not_nan'),
      ('public.promotions',
       'promotions_min_purchase_not_nan'),
      ('public.promotions',
       'promotions_max_discount_not_nan'),
      ('public.menu_promotions',
       'menu_promotions_discount_value_not_nan'),
      ('public.coupons',
       'coupons_usos_not_nan'),
      ('public.coupons',
       'coupons_max_usos_not_nan'),
      ('public.classifieds',
       'classifieds_price_not_nan'),
      ('public.events',
       'events_price_not_nan')
    ) AS targets(table_name, constraint_name)
  LOOP
    -- Tabela que nao existe neste banco nao tem linha para validar.
    IF to_regclass(v_target.table_name) IS NULL THEN
      RAISE NOTICE '% ausente neste banco: % nao se aplica',
        v_target.table_name, v_target.constraint_name;
      CONTINUE;
    END IF;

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
        'constraint % ausente em %: aplique a migration 20261212360000 antes de validar',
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
        'linha historica viola % em %: rode tools/supabase/audit-campaigns-classifieds-money-constraints.sql, corrija as linhas apontadas e reaplique esta migration',
        v_target.constraint_name, v_target.table_name;
    END;
  END LOOP;
END;
$$;
