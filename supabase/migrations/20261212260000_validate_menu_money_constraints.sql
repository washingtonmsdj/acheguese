-- VALIDATE das CHECKs anti-NaN de dinheiro de cardapio (onda 25).
--
-- As 3 CHECKs nasceram NOT VALID na migration 20261212250000:
-- protegem toda escrita nova sem travar o deploy por linha
-- historica com NaN, mas nao provam o historico. Esta migration
-- fecha o ciclo com VALIDATE CONSTRAINT, que confere as linhas
-- existentes e marca a constraint como validada
-- (convalidated = true) sem bloquear leitura/escrita (lock SHARE
-- UPDATE EXCLUSIVE). Mesmo desenho das migrations 20261212180000
-- (delivery), 20261212200000, 20261212220000 (promotions) e
-- 20261212240000 (coupons).
--
-- Sequencia segura de deploy:
--   1. rodar tools/supabase/audit-menu-money-constraints.sql no
--      banco alvo (somente leitura, conta violacoes por constraint
--      e mostra ids de exemplo);
--   2. corrigir/limpar as linhas historicas apontadas (decisao de
--      dados do admin/empresa: preco historico nao se zera por
--      script generico);
--   3. aplicar esta migration.
--
-- Se ainda houver linha divergente, a migration falha nomeando a
-- constraint e desfaz tudo (transacao): nada fica meio-validado e
-- a protecao NOT VALID das escritas novas continua valendo ate a
-- limpeza. Constraint ausente tambem falha fechado, porque
-- significa que a migration 20261212250000 nao foi aplicada neste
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
      ('public.menu_items',
       'menu_items_base_price_not_nan'),
      ('public.menu_item_addons',
       'menu_item_addons_price_not_nan'),
      ('public.menu_item_variants',
       'menu_item_variants_price_adjustment_not_nan')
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
        'constraint % ausente em %: aplique a migration 20261212250000 antes de validar',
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
        'linha historica viola % em %: rode tools/supabase/audit-menu-money-constraints.sql, corrija as linhas apontadas e reaplique esta migration',
        v_target.constraint_name, v_target.table_name;
    END;
  END LOOP;
END;
$$;
