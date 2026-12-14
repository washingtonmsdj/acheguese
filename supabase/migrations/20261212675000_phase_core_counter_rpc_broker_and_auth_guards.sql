BEGIN;

-- Phase Core (validate:migrations): fecha os 5 RPCs mutantes
-- SECURITY DEFINER expostos a anon/authenticated sem guarda de auth
-- criados em 20261212671000, seguindo o precedente dos contadores
-- públicos de business/professional/vaga
-- (20260707122417_harden_public_view_counters_edge_broker):
--
-- 1) Contadores públicos (ride view, banner views/clicks): o navegador
--    não executa mais a RPC direto. A escrita passa pelo broker
--    track-public-view (rate limit + whitelist + UUID), que chama a
--    RPC como service_role.
-- 2) decrement_ride_seats: escrita de reserva, exige sessão
--    autenticada; anon perde EXECUTE.
-- 3) increment_promotion_usage: escrita administrativa, exige admin;
--    anon perde EXECUTE.

-- security-authority: privileged-public-broker public.increment_ride_view_count
REVOKE ALL ON FUNCTION public.increment_ride_view_count(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.increment_ride_view_count(UUID) FROM anon;
REVOKE ALL ON FUNCTION public.increment_ride_view_count(UUID) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.increment_ride_view_count(UUID) TO service_role;

-- security-authority: privileged-public-broker public.increment_banner_views
REVOKE ALL ON FUNCTION public.increment_banner_views(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.increment_banner_views(UUID) FROM anon;
REVOKE ALL ON FUNCTION public.increment_banner_views(UUID) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.increment_banner_views(UUID) TO service_role;

-- security-authority: privileged-public-broker public.increment_banner_clicks
REVOKE ALL ON FUNCTION public.increment_banner_clicks(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.increment_banner_clicks(UUID) FROM anon;
REVOKE ALL ON FUNCTION public.increment_banner_clicks(UUID) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.increment_banner_clicks(UUID) TO service_role;

CREATE OR REPLACE FUNCTION public.decrement_ride_seats(ride_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'decrement_ride_seats_requires_auth'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.ride_requests
  SET available_seats = available_seats - 1
  WHERE id = ride_id
    AND available_seats > 1;
END;
$$;

REVOKE ALL ON FUNCTION public.decrement_ride_seats(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.decrement_ride_seats(UUID) FROM anon;
GRANT EXECUTE ON FUNCTION public.decrement_ride_seats(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.increment_promotion_usage(promotion_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT COALESCE(public.is_admin(auth.uid()), false) THEN
    RAISE EXCEPTION 'increment_promotion_usage_requires_admin'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.promotions
  SET usage_count = COALESCE(usage_count, 0) + 1
  WHERE id = promotion_id
    AND (
      usage_limit IS NULL
      OR usage_limit <= 0
      OR COALESCE(usage_count, 0) < usage_limit
    );
END;
$$;

REVOKE ALL ON FUNCTION public.increment_promotion_usage(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.increment_promotion_usage(UUID) FROM anon;
GRANT EXECUTE ON FUNCTION public.increment_promotion_usage(UUID) TO authenticated;

COMMIT;
