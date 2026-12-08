-- Close two migration-governance gaps found by the full security diagnostics.
-- Forward-only: do not rewrite the already-applied table/function migrations.

BEGIN;

DO $$
BEGIN
  IF to_regprocedure('private.ensure_pending_deletion_write_guards()') IS NULL THEN
    RAISE EXCEPTION 'preflight: pending-deletion write-guard installer is missing';
  END IF;

  IF to_regprocedure('public.handle_new_user()') IS NULL THEN
    RAISE EXCEPTION 'preflight: canonical auth.users signup trigger function is missing';
  END IF;
END
$$;

-- The installer is idempotent and scans every non-extension public table,
-- including tables introduced by migrations after the original cutover.
SELECT private.ensure_pending_deletion_write_guards();

-- handle_new_user is a trigger target, not a client RPC. Trigger execution does
-- not require granting EXECUTE to browser roles or PUBLIC.
REVOKE ALL ON FUNCTION public.handle_new_user()
  FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  v_unguarded_tables integer;
BEGIN
  SELECT count(*)::integer
  INTO v_unguarded_tables
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind IN ('r', 'p')
    AND NOT EXISTS (
      SELECT 1
      FROM pg_depend dependency
      JOIN pg_extension extension_row
        ON extension_row.oid = dependency.refobjid
      WHERE dependency.classid = 'pg_class'::regclass
        AND dependency.objid = c.oid
        AND dependency.deptype = 'e'
    )
    AND NOT EXISTS (
      SELECT 1
      FROM pg_trigger trigger_row
      WHERE trigger_row.tgrelid = c.oid
        AND trigger_row.tgname = 'account_operational_write_guard'
        AND NOT trigger_row.tgisinternal
    );

  IF v_unguarded_tables <> 0 THEN
    RAISE EXCEPTION
      'postcondition: % public tables remain without pending-deletion write guards',
      v_unguarded_tables;
  END IF;

  IF has_function_privilege('anon', 'public.handle_new_user()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.handle_new_user()', 'EXECUTE') THEN
    RAISE EXCEPTION 'postcondition: browser roles can still execute the signup trigger function';
  END IF;
END
$$;

COMMIT;
