-- Lane comunidade onda8: VALIDATE fail-closed das CHECKs de contadores
-- de issue civica (migration 20261212250000, onda 6).
-- Rodar DEPOIS da auditoria (tools/supabase/audit-community-issue-counters.sql)
-- e da correcao das linhas apontadas. Constraint ausente ou historico sujo
-- falha nomeando a constraint, com rollback total; ja validada = no-op.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT * FROM (VALUES
      ('community_issues', 'community_issues_support_count_non_negative'),
      ('community_issues', 'community_issues_comments_count_non_negative'),
      ('community_issues', 'community_issues_report_count_non_negative')
    ) AS t(tbl, cname)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conname = r.cname AND conrelid = format('public.%I', r.tbl)::regclass
    ) THEN
      RAISE EXCEPTION 'COMMUNITY_VALIDATE_BLOCKED: constraint ausente: %', r.cname;
    END IF;
    IF EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conname = r.cname AND conrelid = format('public.%I', r.tbl)::regclass AND convalidated
    ) THEN
      CONTINUE;
    END IF;
    BEGIN
      EXECUTE format('ALTER TABLE public.%I VALIDATE CONSTRAINT %I', r.tbl, r.cname);
    EXCEPTION WHEN check_violation THEN
      RAISE EXCEPTION 'COMMUNITY_VALIDATE_BLOCKED: historico viola a constraint: %', r.cname;
    END;
  END LOOP;
END $$;
