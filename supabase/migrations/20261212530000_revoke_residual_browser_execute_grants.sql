-- Onda 26 (segurança): resíduo de grants de EXECUTE abertos por padrão.
--
-- Funções criadas antes de 20260825230922 nasceram com EXECUTE para
-- PUBLIC, anon e authenticated (default histórico do projeto). As ondas
-- de julho/2026 revogaram esse resíduo em subconjuntos revisados, mas a
-- reconstrução completa da linhagem (CREATE/GRANT/REVOKE estáticos +
-- blocos dinâmicos via pg_proc, em ordem) ainda encontra funções sem
-- nenhum desenho de exposição ao navegador:
--
-- * aggregate_daily_metrics(date) — rollup interno de analytics; nenhum
--   chamador no app, nas Edge Functions ou em cron da linhagem.
-- * notify_upcoming_dpo_deadlines() — SECURITY DEFINER que devolve
--   pedidos ao DPO perto do prazo legal; job interno, nenhum chamador
--   de navegador na linhagem. Não existe em produção (medido em
--   26/12/2026): por isso é a única com guarda de ausência.
-- * work_opportunity_expiration_hours(work_opportunity_type) — helper
--   puro de configuração; os únicos chamadores SQL são as rotinas de
--   expiração (service_role). Nenhum chamador de navegador.
-- * check_territorial_group_member() e validate_post_location() —
--   funções de trigger órfãs: nenhum CREATE TRIGGER da linhagem as
--   liga; EXECUTE direto nelas é inútil por desenho (função de trigger
--   só roda via trigger). Mesmo tratamento da G5
--   (20260830053258) para as ligadas: revoga também de service_role.
-- * generate_unique_slug(text) e communication_slugify(text) — helpers
--   puros de texto com chamadores internos SQL; a migration de criação
--   de generate_unique_slug declara GRANT só para authenticated.
--   Revoga apenas o resíduo PUBLIC/anon, preservando authenticated.
--
-- Fora do escopo de propósito (desenho provado na linhagem): RPCs
-- públicas de leitura (snapshots, cardápio, promoções, busca espacial,
-- eligibility de entrega, analytics ingest/metrics com chamador no
-- cliente) e o helper education_jsonb_array_allowed, usado em CHECK.

REVOKE EXECUTE ON FUNCTION public.aggregate_daily_metrics(date) FROM PUBLIC, anon, authenticated;
DO $migration$
BEGIN
  IF to_regprocedure('public.notify_upcoming_dpo_deadlines()') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.notify_upcoming_dpo_deadlines() FROM PUBLIC, anon, authenticated;
  END IF;
END;
$migration$;
REVOKE EXECUTE ON FUNCTION public.work_opportunity_expiration_hours(work_opportunity_type) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.check_territorial_group_member() FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.validate_post_location() FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.generate_unique_slug(text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.communication_slugify(text) FROM PUBLIC, anon;
