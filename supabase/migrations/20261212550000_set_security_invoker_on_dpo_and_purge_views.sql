-- Onda 29 (lane seguranca): views SECURITY DEFINER residuais.
--
-- A migration 20260706102000_harden_remote_advisor_security_definer_views
-- fixou security_invoker = true em 19 views publicas, mas deixou de fora
-- as 4 views operacionais criadas em abril/2026 — que seguem executando
-- com os privilegios do dono (contornando a RLS das tabelas-base):
--
--   * accounts_awaiting_purge / accounts_ready_for_purge — leem
--     user_deletion_schedule (ds.*) + email de auth.users;
--   * dpo_requests_pending_overdue — SELECT * de dpo_requests
--     (solicitacoes LGPD de titulares);
--   * dpo_requests_stats — agregados de dpo_requests.
--
-- As duas tabelas-base tem RLS habilitada desde a criacao, com policies
-- de dono/admin/service_role. Com security_invoker = true, quem chama
-- enxerga so o que essas policies permitem; service_role e o dono
-- seguem com acesso integral (BYPASSRLS / owner), entao o uso
-- operacional (cron/admin) nao muda. Nenhum corpo de view e redefinido.
--
-- Nota: public.public_business_search NAO e mais view — a migration
-- 20260826003019 a substituiu por tabela read-model com RLS propria.
-- Com esta onda, nao resta nenhuma view vigente na linhagem sem
-- security_invoker = true.

ALTER VIEW IF EXISTS public.accounts_awaiting_purge SET (security_invoker = true);
ALTER VIEW IF EXISTS public.accounts_ready_for_purge SET (security_invoker = true);
ALTER VIEW IF EXISTS public.dpo_requests_pending_overdue SET (security_invoker = true);
ALTER VIEW IF EXISTS public.dpo_requests_stats SET (security_invoker = true);
