-- VALIDATE da CHECK de dinheiro do snapshot de contrato
-- de assinaturas (user_subscriptions.contract_snapshot)
-- -- onda 32.
--
-- A CHECK nasceu NOT VALID na migration 20261212500000:
-- protege toda escrita nova sem travar o deploy por
-- linha historica suja, mas nao prova o historico. Esta
-- migration fecha o ciclo com VALIDATE CONSTRAINT, que
-- confere as linhas existentes e marca a constraint
-- como validada (convalidated = true) sem bloquear
-- leitura/escrita (lock SHARE UPDATE EXCLUSIVE). Mesmo
-- desenho das migrations 20261212180000 (delivery),
-- 20261212200000, 20261212220000 (promotions),
-- 20261212240000 (coupons), 20261212260000 (cardapio),
-- 20261212310000 (delivery/pizzaria), 20261212350000
-- (mobilidade), 20261212370000
-- (campanhas/classificados), 20261212430000
-- (perfis/catalogo/analytics), 20261212450000
-- (entregas legadas/educacao) e 20261212490000 (ledger
-- de billing).
--
-- Sequencia segura de deploy:
--   1. rodar
--      tools/supabase/audit-user-subscriptions-snapshot-money-constraints.sql
--      no banco alvo (somente leitura, conta violacoes
--      por constraint e mostra ids de exemplo);
--   2. corrigir/limpar as linhas historicas apontadas
--      (decisao de dados do admin: valor historico nao
--      se zera por script generico);
--   3. aplicar esta migration.
--
-- Se ainda houver linha divergente, a migration falha
-- nomeando a constraint e desfaz tudo (transacao): nada
-- fica meio-validado e a protecao NOT VALID das
-- escritas novas continua valendo ate a limpeza.
-- Constraint ausente tambem falha fechado, porque
-- significa que a migration 20261212500000 nao foi
-- aplicada neste banco. Reaplicar depois de validado e
-- no-op (convalidated ja true).

DO $$
DECLARE
  v_target RECORD;
  v_validated BOOLEAN;
BEGIN
  FOR v_target IN
    SELECT *
    FROM (VALUES
      ('public.user_subscriptions',
       'user_subscriptions_contract_snapshot_price_cents_valid')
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
        'constraint % ausente em %: aplique a migration 20261212500000 antes de validar',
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
        'linha historica viola % em %: rode tools/supabase/audit-user-subscriptions-snapshot-money-constraints.sql, corrija as linhas apontadas e reaplique esta migration',
        v_target.constraint_name, v_target.table_name;
    END;
  END LOOP;
END;
$$;
