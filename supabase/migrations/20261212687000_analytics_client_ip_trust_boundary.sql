-- Client-IP trust boundary for public analytics ingestion.
--
-- 20260926011000 derived the network rate-limit identity from the FIRST
-- x-forwarded-for entry. Proxies only append to the right, so the first
-- entry is whatever the client typed: rotating it minted a fresh
-- 'network' bucket per request and bypassed the 240/min network limit
-- (the per-user/session limits still applied).
--
-- Same contract as the Edge helper getTrustedClientIp
-- (docs/contracts/client-ip-trust-boundary.md): only cf-connecting-ip,
-- the header the Cloudflare edge overwrites with the TCP peer, counts
-- as network identity. A missing, multi-address or invalid value fails
-- closed with the existing error codes; x-real-ip and x-forwarded-for
-- are never consulted because the client can write both.
--
-- Forward migration only; applies through the #660 flow. Before apply,
-- confirm cf-connecting-ip reaches PostgREST request.headers in
-- production (probe in the contract doc) or analytics ingestion will
-- fail closed instead of silently trusting a spoofable header.

BEGIN;

CREATE OR REPLACE FUNCTION private.enforce_analytics_ingest_rate_limits(
  p_auth_uid uuid,
  p_session_id text
)
RETURNS void
LANGUAGE plpgsql
SET search_path TO 'pg_catalog', 'private', 'pg_temp'
SET statement_timeout TO '750ms'
AS $function$
DECLARE
  v_headers jsonb := COALESCE(
    NULLIF(current_setting('request.headers', true), '')::jsonb,
    '{}'::jsonb
  );
  v_connecting_ip text;
  v_client_ip inet;
  v_client_network inet;
BEGIN
  v_connecting_ip := NULLIF(btrim(v_headers ->> 'cf-connecting-ip'), '');

  IF v_connecting_ip IS NULL THEN
    RAISE EXCEPTION 'analytics_client_ip_unavailable'
      USING ERRCODE = '42501';
  END IF;

  -- A list means some hop merged/appended values; which entry is the
  -- peer is unknowable here, so refuse instead of guessing.
  IF position(',' IN v_connecting_ip) > 0 THEN
    RAISE EXCEPTION 'analytics_client_ip_invalid'
      USING ERRCODE = '42501';
  END IF;

  BEGIN
    v_client_ip := v_connecting_ip::inet;
  EXCEPTION
    WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'analytics_client_ip_invalid'
        USING ERRCODE = '42501';
  END;

  -- Aggregate IPv6 by /64 so rotating interface identifiers cannot bypass the
  -- limiter. IPv4 remains host-specific (/32).
  v_client_network := network(
    set_masklen(v_client_ip, CASE family(v_client_ip) WHEN 6 THEN 64 ELSE 32 END)
  )::inet;

  PERFORM private.consume_analytics_ingest_rate_limit(
    'network',
    v_client_network::text,
    240
  );

  IF p_auth_uid IS NOT NULL THEN
    PERFORM private.consume_analytics_ingest_rate_limit(
      'user',
      p_auth_uid::text,
      120
    );
  ELSIF p_session_id IS NOT NULL THEN
    PERFORM private.consume_analytics_ingest_rate_limit(
      'session',
      p_session_id,
      120
    );
  ELSE
    RAISE EXCEPTION 'analytics_session_required'
      USING ERRCODE = '22023';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION private.enforce_analytics_ingest_rate_limits(uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
