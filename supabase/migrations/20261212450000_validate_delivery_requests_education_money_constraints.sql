-- VALIDATE das CHECKs de dinheiro das entregas legadas
-- (delivery_requests) e do preco inicial dos programas de
-- educacao (onda 30).
--
-- As 3 CHECKs nasceram NOT VALID na migration 20261212440000:
-- protegem toda escrita nova sem travar o deploy por linha
-- historica suja, mas nao provam o historico. Esta migration
-- fecha o ciclo com VALIDATE CONSTRAINT, que confere as linhas
-- existentes e marca a constraint como validada
-- (convalidated = true) sem bloquear leitura/escrita (lock
-- SHARE UPDATE EXCLUSIVE). Mesmo desenho das migrations
-- 20261212180000 (delivery), 20261212200000, 20261212220000
-- (promotions), 20261212240000 (coupons), 20261212260000
-- (cardapio), 20261212310000 (delivery/pizzaria), 20261212350000
-- (mobilidade), 20261212370000 (campanhas/classificados) e
-- 20261212430000 (perfis/catalogo/analytics).
--
-- Sequencia segura de deploy:
--   1. rodar
--      tools/supabase/audit-delivery-requests-education-money-constraints.sql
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
-- 20261212440000 nao foi aplicada neste banco. Tabela ausente
-- (delivery_requests, aposentada em 20260830033337) e pulada com
-- aviso. Reaplicar depois
-- de validado e no-op (convalidated ja true).

DO $$
DECLARE
  v_target RECORD;
  v_validated BOOLEAN;
BEGIN
  FOR v_target IN
    SELECT *
    FROM (VALUES
      ('public.delivery_requests',
       'delivery_requests_delivery_fee_money_valid'),
      ('public.delivery_requests',
       'delivery_requests_driver_payment_money_valid'),
      ('public.education_programs',
       'education_programs_price_from_money_valid')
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
        'constraint % ausente em %: aplique a migration 20261212440000 antes de validar',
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
        'linha historica viola % em %: rode tools/supabase/audit-delivery-requests-education-money-constraints.sql, corrija as linhas apontadas e reaplique esta migration',
        v_target.constraint_name, v_target.table_name;
    END;
  END LOOP;
END;
$$;
