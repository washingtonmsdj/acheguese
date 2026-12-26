-- Onda 25 (segurança): fixa o search_path das 23 funções SECURITY DEFINER
-- cuja definição vigente na linhagem não declara search_path.
--
-- Sem search_path fixo, a resolução de nomes sem qualificação dentro de
-- uma função SECURITY DEFINER usa o search_path da sessão chamadora: um
-- objeto criado por papel menos privilegiado num esquema à frente de
-- public no caminho dele pode sombrear tabelas/funções reais e executar
-- com os privilégios do dono da função (classe "Function Search Path
-- Mutable" do Security Advisor; regra do SECURITY.md: nenhuma RPC
-- SECURITY DEFINER exposta sem search_path fixo).
--
-- A auditoria refez a linhagem inteira (definição vigente de cada
-- função, por nome + tipos dos argumentos) e conferiu corpo a corpo:
-- os 23 corpos só referenciam objetos de public sem qualificação,
-- auth.uid() qualificado e funções de pg_catalog — nenhum chama função
-- de private sem qualificação. Fixar `public, pg_temp` (convenção
-- dominante da linhagem) preserva o comportamento atual e fecha a
-- classe sem redefinir nenhum corpo: é só ALTER FUNCTION ... SET.
--
-- notify_upcoming_dpo_deadlines() está na linhagem, mas não existe em
-- produção (medido em 26/12/2026). Sem a função não há o que fixar: ela é
-- a única com guarda de ausência; qualquer outra ausente segue falhando.

ALTER FUNCTION public.audit_education_lead_status_change() SET search_path = public, pg_temp;
ALTER FUNCTION public.can_use_premium_link(uuid) SET search_path = public, pg_temp;
ALTER FUNCTION public.cleanup_expired_cache() SET search_path = public, pg_temp;
ALTER FUNCTION public.cleanup_old_logs() SET search_path = public, pg_temp;
ALTER FUNCTION public.delete_cache(text) SET search_path = public, pg_temp;
ALTER FUNCTION public.delete_cache_pattern(text) SET search_path = public, pg_temp;
ALTER FUNCTION public.get_all_site_settings() SET search_path = public, pg_temp;
ALTER FUNCTION public.get_cache(text) SET search_path = public, pg_temp;
ALTER FUNCTION public.get_cache_stats() SET search_path = public, pg_temp;
ALTER FUNCTION public.get_conversion_funnel(timestamptz, timestamptz) SET search_path = public, pg_temp;
ALTER FUNCTION public.get_daily_events(text, timestamptz, timestamptz) SET search_path = public, pg_temp;
ALTER FUNCTION public.get_event_statistics(text, timestamptz, timestamptz) SET search_path = public, pg_temp;
ALTER FUNCTION public.get_logs_statistics(timestamptz, timestamptz) SET search_path = public, pg_temp;
ALTER FUNCTION public.get_qr_code_analytics(uuid) SET search_path = public, pg_temp;
ALTER FUNCTION public.get_user_journey(uuid, integer) SET search_path = public, pg_temp;
ALTER FUNCTION public.log_role_change() SET search_path = public, pg_temp;
ALTER FUNCTION public.log_slug_change() SET search_path = public, pg_temp;
DO $migration$
BEGIN
  IF to_regprocedure('public.notify_upcoming_dpo_deadlines()') IS NOT NULL THEN
    ALTER FUNCTION public.notify_upcoming_dpo_deadlines() SET search_path = public, pg_temp;
  END IF;
END;
$migration$;
ALTER FUNCTION public.search_logs(log_level, uuid, text, timestamptz, timestamptz, integer, integer) SET search_path = public, pg_temp;
ALTER FUNCTION public.set_cache(text, jsonb, integer, text) SET search_path = public, pg_temp;
ALTER FUNCTION public.update_business_favorites_count() SET search_path = public, pg_temp;
ALTER FUNCTION public.update_business_recommendations_count() SET search_path = public, pg_temp;
ALTER FUNCTION public.upsert_site_setting(text, jsonb, text) SET search_path = public, pg_temp;
