-- Vagas onda 10: VALIDATE fail-closed das CHECKs de quantidade e expiracao.
-- Cobre vagas_quantidade_positiva (onda 8 de classificados, migration
-- 20261212200000 — aplicar ANTES desta) e vagas_expires_at_after_created_at
-- (onda 10, migration 20261212230000 — aplicar ANTES desta).
-- Rodar DEPOIS da auditoria
-- (tools/supabase/audit-vagas-quantity-expiry-constraints.sql) e da
-- correcao das linhas apontadas. Constraint ausente ou historico sujo
-- falha nomeando a constraint, com rollback total; ja validada = no-op.
DO $$
DECLARE
  c text;
  constraints text[] := ARRAY[
    'vagas_quantidade_positiva',
    'vagas_expires_at_after_created_at'
  ];
BEGIN
  FOREACH c IN ARRAY constraints LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = c AND conrelid = 'public.vagas'::regclass
    ) THEN
      RAISE EXCEPTION 'VAGAS_QUANTITY_EXPIRY_VALIDATE_BLOCKED: constraint ausente: %', c;
    END IF;
    IF EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = c AND conrelid = 'public.vagas'::regclass AND convalidated
    ) THEN
      CONTINUE;
    END IF;
    BEGIN
      EXECUTE format('ALTER TABLE public.vagas VALIDATE CONSTRAINT %I', c);
    EXCEPTION WHEN check_violation THEN
      RAISE EXCEPTION 'VAGAS_QUANTITY_EXPIRY_VALIDATE_BLOCKED: historico viola a constraint: %', c;
    END;
  END LOOP;
END $$;
