-- Analytics ingest rate-limit buckets: audit hardening.
--
-- Buckets audited (20260926011000, limits unchanged by this migration):
--   network  240/min  key = client network (/32 IPv4, /64 IPv6)
--   user     120/min  key = auth.uid()          (authenticated callers)
--   session  120/min  key = caller session_id   (anonymous callers)
-- Fixed 1-minute window anchored at the first request of the window.
-- Full audit, accepted risks and owner decisions:
-- docs/contracts/analytics-rate-limit-buckets.md
--
-- SEQUENCE: apply AFTER the client-IP trust-boundary migration
-- (acheg-clientip renumerado, 20261212687000).
-- The enforce function below restates that version (cf-connecting-ip
-- only, fail closed) plus the mapped-IPv6 fix; applying this file
-- without it would switch the network identity source without the
-- production header probe that patch requires. Forward migration
-- only; applies through the #660 flow, never db push directly.
--
-- Fixes:
--   1. Rejected-at-limit requests no longer take the bucket row lock:
--      consume() first does a lock-free read and raises before the
--      upsert when the committed window is already at the limit.
--      Previously every rejected attempt locked the (possibly shared
--      NAT) network row, incremented, raised and rolled back, so a
--      flood at the limit serialized legitimate callers behind it.
--      The upsert and its post-check stay authoritative for races.
--   2. Prune could not keep up and could time out: no index on
--      updated_at (seq scan + sort under a 2s statement timeout),
--      5000 rows/hour against up to 240 new session rows/min/IP from
--      session rotation, and 24h retention for state that is useless
--      after its 1-minute window. Now: index, 1h retention (still far
--      beyond the window, and less IP/session retention), batch
--      20000 every 15 minutes.
--   3. IPv4-mapped IPv6 (::ffff:a.b.c.d) collapsed every mapped
--      client into the single ::/64 network bucket. Mapped addresses
--      are normalized to the embedded IPv4 (/32) so they share the
--      bucket of the same client arriving as plain IPv4. Any masklen
--      carried by the header value is stripped via host() first.
--   4. Session-ownership probing consumed no quota and held locks
--      (see track_analytics_event below).

BEGIN;

CREATE INDEX IF NOT EXISTS analytics_ingest_rate_limits_updated_at_idx
  ON private.analytics_ingest_rate_limits (updated_at);

CREATE OR REPLACE FUNCTION private.consume_analytics_ingest_rate_limit(
  p_scope text,
  p_bucket_key text,
  p_limit integer
)
RETURNS void
LANGUAGE plpgsql
SET search_path TO 'pg_catalog', 'private', 'pg_temp'
SET statement_timeout TO '500ms'
AS $function$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_count integer;
  v_existing_count integer;
  v_existing_window_started_at timestamptz;
BEGIN
  IF p_scope NOT IN ('network', 'user', 'session')
     OR p_bucket_key IS NULL
     OR char_length(p_bucket_key) NOT BETWEEN 1 AND 192
     OR p_limit NOT BETWEEN 1 AND 10000 THEN
    RAISE EXCEPTION 'invalid_analytics_rate_limit_configuration'
      USING ERRCODE = '22023';
  END IF;

  -- Lock-free early reject: if the committed window is fresh and already
  -- at the limit, refuse without locking or writing the bucket row.
  -- Concurrent in-flight increments are invisible here by design; the
  -- upsert below serializes them and its post-check still decides.
  SELECT limits.request_count, limits.window_started_at
    INTO v_existing_count, v_existing_window_started_at
    FROM private.analytics_ingest_rate_limits AS limits
   WHERE limits.scope = p_scope
     AND limits.bucket_key = p_bucket_key;

  IF FOUND
     AND v_existing_window_started_at > v_now - interval '1 minute'
     AND v_existing_count >= p_limit THEN
    RAISE EXCEPTION 'analytics_rate_limit_exceeded'
      USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO private.analytics_ingest_rate_limits AS limits (
    scope,
    bucket_key,
    window_started_at,
    request_count,
    updated_at
  ) VALUES (
    p_scope,
    p_bucket_key,
    v_now,
    1,
    v_now
  )
  ON CONFLICT (scope, bucket_key) DO UPDATE
    SET request_count = CASE
          WHEN limits.window_started_at <= EXCLUDED.window_started_at - interval '1 minute'
            THEN 1
          ELSE limits.request_count + 1
        END,
        window_started_at = CASE
          WHEN limits.window_started_at <= EXCLUDED.window_started_at - interval '1 minute'
            THEN EXCLUDED.window_started_at
          ELSE limits.window_started_at
        END,
        updated_at = EXCLUDED.updated_at
  RETURNING request_count INTO v_count;

  IF v_count > p_limit THEN
    RAISE EXCEPTION 'analytics_rate_limit_exceeded'
      USING ERRCODE = 'P0001';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION private.consume_analytics_ingest_rate_limit(text, text, integer)
  FROM PUBLIC, anon, authenticated, service_role;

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
  v_mapped_host bigint;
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

  -- Strip any masklen the header value carried; identity is the host.
  v_client_ip := host(v_client_ip)::inet;

  -- IPv4-mapped IPv6 must not aggregate by /64: every mapped client
  -- shares the ::/64 prefix, so they would all fight over one network
  -- bucket. Normalize to the embedded IPv4 address instead.
  IF family(v_client_ip) = 6
     AND v_client_ip <<= inet '::ffff:0.0.0.0/96' THEN
    v_mapped_host := v_client_ip - inet '::ffff:0.0.0.0';
    v_client_ip := format(
      '%s.%s.%s.%s',
      (v_mapped_host >> 24) & 255,
      (v_mapped_host >> 16) & 255,
      (v_mapped_host >> 8) & 255,
      v_mapped_host & 255
    )::inet;
  END IF;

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

CREATE OR REPLACE FUNCTION private.prune_analytics_ingest_rate_limits(
  p_batch_size integer DEFAULT 20000
)
RETURNS integer
LANGUAGE plpgsql
SET search_path TO 'pg_catalog', 'private', 'pg_temp'
SET statement_timeout TO '2s'
AS $function$
DECLARE
  v_deleted integer := 0;
BEGIN
  IF p_batch_size NOT BETWEEN 1 AND 20000 THEN
    RAISE EXCEPTION 'invalid_analytics_rate_limit_prune_batch'
      USING ERRCODE = '22023';
  END IF;

  -- Bucket state is meaningless once its 1-minute window has passed;
  -- the next consume resets it. One hour of retention is already
  -- generous and keeps IP/session keys for less time than the
  -- previous 24 hours.
  WITH stale AS (
    SELECT ctid
    FROM private.analytics_ingest_rate_limits
    WHERE updated_at < clock_timestamp() - interval '1 hour'
    ORDER BY updated_at
    LIMIT p_batch_size
  )
  DELETE FROM private.analytics_ingest_rate_limits AS limits
  USING stale
  WHERE limits.ctid = stale.ctid;

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$function$;

REVOKE ALL ON FUNCTION private.prune_analytics_ingest_rate_limits(integer)
  FROM PUBLIC, anon, authenticated, service_role;

-- security-authority: public-rpc public.track_analytics_event
CREATE OR REPLACE FUNCTION public.track_analytics_event(
  p_entity_type text,
  p_entity_id uuid,
  p_event_type public.analytics_event_type,
  p_event_source public.analytics_event_source DEFAULT 'web'::public.analytics_event_source,
  p_user_id uuid DEFAULT NULL::uuid,
  p_session_id text DEFAULT NULL::text,
  p_ip_address inet DEFAULT NULL::inet,
  p_user_agent text DEFAULT NULL::text,
  p_referrer text DEFAULT NULL::text,
  p_latitude numeric DEFAULT NULL::numeric,
  p_longitude numeric DEFAULT NULL::numeric,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'extensions', 'private', 'pg_temp'
SET statement_timeout TO '2s'
AS $function$
DECLARE
  v_event_id uuid := gen_random_uuid();
  v_auth_uid uuid := auth.uid();
  v_is_service_role boolean := coalesce(auth.role() = 'service_role', false);
  v_effective_user_id uuid;
  v_session_id text := nullif(btrim(p_session_id), '');
  v_metadata jsonb := coalesce(p_metadata, '{}'::jsonb);
  v_existing_session_user uuid;
BEGIN
  IF p_entity_type IS NULL
     OR char_length(p_entity_type) NOT BETWEEN 1 AND 64
     OR p_entity_type !~ '^[a-z][a-z0-9_]{0,63}$' THEN
    RAISE EXCEPTION 'invalid_analytics_entity_type' USING ERRCODE = '22023';
  END IF;

  IF p_entity_id IS NULL THEN
    RAISE EXCEPTION 'analytics_entity_id_required' USING ERRCODE = '22023';
  END IF;

  IF v_session_id IS NOT NULL AND (
       char_length(v_session_id) > 128
       OR v_session_id !~ '^[A-Za-z0-9:_-]+$'
     ) THEN
    RAISE EXCEPTION 'invalid_analytics_session_id' USING ERRCODE = '22023';
  END IF;

  IF NOT v_is_service_role AND v_auth_uid IS NULL AND v_session_id IS NULL THEN
    RAISE EXCEPTION 'analytics_session_required' USING ERRCODE = '22023';
  END IF;

  IF jsonb_typeof(v_metadata) <> 'object' OR octet_length(v_metadata::text) > 8192 THEN
    RAISE EXCEPTION 'invalid_analytics_metadata' USING ERRCODE = '22023';
  END IF;

  IF p_user_agent IS NOT NULL AND char_length(p_user_agent) > 512 THEN
    RAISE EXCEPTION 'analytics_user_agent_too_long' USING ERRCODE = '22023';
  END IF;

  IF p_referrer IS NOT NULL AND char_length(p_referrer) > 2048 THEN
    RAISE EXCEPTION 'analytics_referrer_too_long' USING ERRCODE = '22023';
  END IF;

  IF p_latitude IS NOT NULL AND (p_latitude < -90 OR p_latitude > 90) THEN
    RAISE EXCEPTION 'analytics_latitude_out_of_range' USING ERRCODE = '22023';
  END IF;

  IF p_longitude IS NOT NULL AND (p_longitude < -180 OR p_longitude > 180) THEN
    RAISE EXCEPTION 'analytics_longitude_out_of_range' USING ERRCODE = '22023';
  END IF;

  IF NOT v_is_service_role
     AND p_event_type IN (
       'order_started'::public.analytics_event_type,
       'order_completed'::public.analytics_event_type,
       'order_cancelled'::public.analytics_event_type,
       'delivery_requested'::public.analytics_event_type,
       'delivery_completed'::public.analytics_event_type
     ) THEN
    RAISE EXCEPTION 'analytics_operational_event_requires_service_role'
      USING ERRCODE = '42501';
  END IF;

  IF v_is_service_role THEN
    v_effective_user_id := p_user_id;
  ELSE
    IF p_user_id IS NOT NULL AND (v_auth_uid IS NULL OR p_user_id <> v_auth_uid) THEN
      RAISE EXCEPTION 'analytics_user_spoofing_blocked' USING ERRCODE = '42501';
    END IF;
    v_effective_user_id := p_user_id;

    -- Bucket audit (20261212692000): reject a session owned by another
    -- user BEFORE consuming quota. The previous order incremented both
    -- buckets, raised analytics_session_not_owned and rolled the counters
    -- back, so ownership probing was unlimited and each probe held the
    -- network/user bucket row locks plus the victim session row lock.
    -- This plain read takes no lock; the FOR UPDATE check after the
    -- event insert still closes the race.
    IF v_session_id IS NOT NULL THEN
      SELECT s.user_id
        INTO v_existing_session_user
        FROM public.analytics_sessions s
       WHERE s.session_id = v_session_id;

      IF FOUND
         AND v_existing_session_user IS NOT NULL
         AND v_existing_session_user IS DISTINCT FROM v_effective_user_id THEN
        RAISE EXCEPTION 'analytics_session_not_owned' USING ERRCODE = '42501';
      END IF;
    END IF;

    -- Never trust p_ip_address for browser authority. The private helper derives
    -- the client network from PostgREST request.headers and applies both a
    -- network bucket and an identity/session bucket atomically.
    PERFORM private.enforce_analytics_ingest_rate_limits(v_auth_uid, v_session_id);
  END IF;

  INSERT INTO public.analytics_events (
    id,
    entity_type,
    entity_id,
    event_type,
    event_source,
    user_id,
    session_id,
    ip_address,
    user_agent,
    referrer,
    latitude,
    longitude,
    metadata
  ) VALUES (
    v_event_id,
    p_entity_type,
    p_entity_id,
    p_event_type,
    p_event_source,
    v_effective_user_id,
    v_session_id,
    CASE WHEN v_is_service_role THEN p_ip_address ELSE NULL END,
    CASE WHEN v_is_service_role THEN p_user_agent ELSE NULL END,
    CASE WHEN v_is_service_role THEN p_referrer ELSE NULL END,
    CASE WHEN v_is_service_role THEN p_latitude ELSE NULL END,
    CASE WHEN v_is_service_role THEN p_longitude ELSE NULL END,
    v_metadata
  );

  IF v_session_id IS NOT NULL THEN
    SELECT s.user_id
      INTO v_existing_session_user
      FROM public.analytics_sessions s
     WHERE s.session_id = v_session_id
     FOR UPDATE;

    IF FOUND
       AND NOT v_is_service_role
       AND v_existing_session_user IS NOT NULL
       AND v_existing_session_user IS DISTINCT FROM v_effective_user_id THEN
      RAISE EXCEPTION 'analytics_session_not_owned' USING ERRCODE = '42501';
    END IF;

    INSERT INTO public.analytics_sessions (
      session_id,
      user_id,
      ip_address,
      user_agent,
      first_seen_at,
      last_seen_at,
      metadata
    ) VALUES (
      v_session_id,
      v_effective_user_id,
      CASE WHEN v_is_service_role THEN p_ip_address ELSE NULL END,
      CASE WHEN v_is_service_role THEN p_user_agent ELSE NULL END,
      now(),
      now(),
      '{}'::jsonb
    )
    ON CONFLICT (session_id) DO UPDATE
      SET last_seen_at = now(),
          user_id = coalesce(public.analytics_sessions.user_id, excluded.user_id);
  END IF;

  RETURN v_event_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.track_analytics_event(
  text,
  uuid,
  public.analytics_event_type,
  public.analytics_event_source,
  uuid,
  text,
  inet,
  text,
  text,
  numeric,
  numeric,
  jsonb
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.track_analytics_event(
  text,
  uuid,
  public.analytics_event_type,
  public.analytics_event_source,
  uuid,
  text,
  inet,
  text,
  text,
  numeric,
  numeric,
  jsonb
) TO anon, authenticated, service_role;

DO $block$
DECLARE
  v_job_id bigint;
BEGIN
  FOR v_job_id IN
    SELECT jobid
    FROM cron.job
    WHERE jobname = 'acheguese-analytics-ingest-rate-limit-retention'
  LOOP
    PERFORM cron.unschedule(v_job_id);
  END LOOP;

  PERFORM cron.schedule(
    'acheguese-analytics-ingest-rate-limit-retention',
    '*/15 * * * *',
    $cron$SELECT private.prune_analytics_ingest_rate_limits();$cron$
  );
END;
$block$;

COMMIT;
