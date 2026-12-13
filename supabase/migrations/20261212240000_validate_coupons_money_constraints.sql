-- VALIDATE das CHECKs de desconto/contagem de coupons (onda
-- 2026121223).
--
-- As 4 CHECKs nasceram NOT VALID: protegem toda escrita nova sem
-- travar o deploy por linha historica divergente, mas nao provam o
-- historico. Esta migration fecha o ciclo com VALIDATE CONSTRAINT,
-- que confere as linhas existentes e marca a constraint como
-- validada (convalidated = true) sem bloquear leitura/escrita
-- (lock SHARE UPDATE EXCLUSIVE). Mesmo desenho das migrations
-- 20261212180000 (delivery), 20261212200000 (dinheiro fora de
-- delivery) e 20261212220000 (promotions).
--
-- Sequencia segura de deploy:
--   1. rodar tools/supabase/audit-coupons-money-constraints.sql
--      no banco alvo (somente leitura, conta violacoes por
--      constraint e mostra ids de exemplo);
--   2. corrigir/limpar as linhas historicas apontadas (decisao de
--      dados do admin: desconto e limite de cupom nao se zeram por
--      script generico);
--   3. aplicar esta migration.
--
-- Se ainda houver linha divergente, a migration falha nomeando a
-- constraint e desfaz tudo (transacao): nada fica meio-validado e a
-- protecao NOT VALID das escritas novas continua valendo ate a
-- limpeza. Constraint ausente tambem falha fechado, porque significa
-- que a migration 20261212230000 nao foi aplicada neste banco (ou a
-- tabela coupons nem existe nele -- ela nao nasceu da linhagem de
-- migrations). Reaplicar depois de validado e no-op
-- (convalidated ja true).

DO $$
DECLARE
  v_target RECORD;
  v_validated BOOLEAN;
BEGIN
  FOR v_target IN
    SELECT *
    FROM (VALUES
      ('public.coupons',
       'coupons_usos_non_negative'),
      ('public.coupons',
       'coupons_max_usos_non_negative'),
      ('public.coupons',
       'coupons_usos_within_max'),
      ('public.coupons',
       'coupons_discount_valid_for_type')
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
        'constraint % ausente em %: aplique a migration 20261212230000 antes de validar',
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
        'linha historica viola % em %: rode tools/supabase/audit-coupons-money-constraints.sql, corrija as linhas apontadas e reaplique esta migration',
        v_target.constraint_name, v_target.table_name;
    END;
  END LOOP;
END;
$$;
