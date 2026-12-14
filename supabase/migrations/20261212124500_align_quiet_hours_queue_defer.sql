-- Quiet hours alinhado entre SQL, fila (outbox) e edge functions.
--
-- Antes: is_in_quiet_hours usava o relógio do servidor (relógio do
-- servidor, UTC no Supabase) e exigia o dia ATUAL em quiet_hours_days,
-- enquanto o TS das edge functions (supabase/functions/_shared/quietHours.ts)
-- usa America/Sao_Paulo e o dia em que a janela COMEÇOU. Resultado: sexta
-- 22:00-07:00 só-sexta silenciava sábado 01:00 no push/e-mail, mas não no
-- SQL; e 23:00 de Brasília (02:00 UTC) nem era noite para o SQL.
-- A fila também não adiava nada: materializava na hora, e push/e-mail
-- descartavam com 403 em vez de esperar o fim do silêncio.
--
-- Agora uma regra só, nos três lugares:
-- - relógio America/Sao_Paulo, dias ISO 1=segunda..7=domingo;
-- - janela atravessa a meia-noite pertencendo ao dia de início;
-- - quiet_hours_days NULL = todos os dias; início/fim inclusivos;
-- - transacional e urgente nunca esperam;
-- - na fila, item em quiet hours é ADIADO para o fim da janela
--   (available_at), sem queimar tentativa nem virar suppressed.

CREATE SCHEMA IF NOT EXISTS private;

-- security-authority: internal-function private.quiet_hours_ends_at
CREATE OR REPLACE FUNCTION private.quiet_hours_ends_at(
  p_start TIME,
  p_end TIME,
  p_days INTEGER[],
  p_now TIMESTAMPTZ DEFAULT clock_timestamp()
)
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
STABLE
SET search_path = public, private, pg_temp
AS $$
DECLARE
  v_local TIMESTAMP;
  v_minutes INTEGER;
  v_start_minutes INTEGER;
  v_end_minutes INTEGER;
  v_today INTEGER;
  v_yesterday INTEGER;
  v_ends_local TIMESTAMP;
BEGIN
  IF p_start IS NULL OR p_end IS NULL OR p_now IS NULL THEN
    RETURN NULL;
  END IF;

  v_local := p_now AT TIME ZONE 'America/Sao_Paulo';
  v_minutes := EXTRACT(HOUR FROM v_local)::INTEGER * 60
             + EXTRACT(MINUTE FROM v_local)::INTEGER;
  v_start_minutes := EXTRACT(HOUR FROM p_start)::INTEGER * 60
                   + EXTRACT(MINUTE FROM p_start)::INTEGER;
  v_end_minutes := EXTRACT(HOUR FROM p_end)::INTEGER * 60
                 + EXTRACT(MINUTE FROM p_end)::INTEGER;
  v_today := EXTRACT(ISODOW FROM v_local)::INTEGER;
  v_yesterday := CASE WHEN v_today = 1 THEN 7 ELSE v_today - 1 END;

  IF v_start_minutes <= v_end_minutes THEN
    -- Janela no mesmo dia (início = fim silencia só aquele minuto).
    IF (p_days IS NULL OR v_today = ANY(p_days))
       AND v_minutes BETWEEN v_start_minutes AND v_end_minutes THEN
      v_ends_local := date_trunc('day', v_local)
        + make_interval(mins => v_end_minutes + 1);
    ELSE
      RETURN NULL;
    END IF;
  ELSIF v_minutes >= v_start_minutes THEN
    -- Parte da noite: a janela começou hoje, termina amanhã.
    IF p_days IS NULL OR v_today = ANY(p_days) THEN
      v_ends_local := date_trunc('day', v_local) + INTERVAL '1 day'
        + make_interval(mins => v_end_minutes + 1);
    ELSE
      RETURN NULL;
    END IF;
  ELSIF v_minutes <= v_end_minutes THEN
    -- Parte da madrugada: a janela começou ontem.
    IF p_days IS NULL OR v_yesterday = ANY(p_days) THEN
      v_ends_local := date_trunc('day', v_local)
        + make_interval(mins => v_end_minutes + 1);
    ELSE
      RETURN NULL;
    END IF;
  ELSE
    RETURN NULL;
  END IF;

  RETURN v_ends_local AT TIME ZONE 'America/Sao_Paulo';
END;
$$;

REVOKE ALL ON FUNCTION private.quiet_hours_ends_at(TIME, TIME, INTEGER[], TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.quiet_hours_ends_at(TIME, TIME, INTEGER[], TIMESTAMPTZ)
  TO service_role;

-- Mesma assinatura de sempre; só a regra muda para a do TS/fila.
CREATE OR REPLACE FUNCTION public.is_in_quiet_hours(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.notification_preferences preferences
     WHERE preferences.user_id = p_user_id
       AND private.quiet_hours_ends_at(
             preferences.quiet_hours_start,
             preferences.quiet_hours_end,
             preferences.quiet_hours_days,
             clock_timestamp()) IS NOT NULL
  );
$$;

COMMENT ON FUNCTION public.is_in_quiet_hours(UUID) IS
  'Quiet hours America/Sao_Paulo, janela da madrugada pertence ao dia de início; mesma regra da fila e das edge functions';

-- Fila: processador recriado com adiamento por quiet hours.
CREATE OR REPLACE FUNCTION private.process_notification_outbox(
  p_limit INTEGER DEFAULT 200,
  p_worker_id TEXT DEFAULT 'pg_cron'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
DECLARE
  v_item private.notification_outbox%ROWTYPE;
  v_notification_id UUID;
  v_attempt_count SMALLINT;
  v_processed INTEGER := 0;
  v_delivered INTEGER := 0;
  v_suppressed INTEGER := 0;
  v_retried INTEGER := 0;
  v_dead_lettered INTEGER := 0;
  v_deferred INTEGER := 0;
  v_quiet_ends_at TIMESTAMPTZ;
  v_error TEXT;
BEGIN
  p_limit := greatest(1, least(COALESCE(p_limit, 200), 500));
  p_worker_id := left(COALESCE(NULLIF(btrim(p_worker_id), ''), 'worker'), 120);

  FOR v_item IN
    SELECT outbox.*
    FROM private.notification_outbox outbox
    WHERE outbox.status = 'pending'
      AND outbox.available_at <= now()
    ORDER BY outbox.available_at ASC, outbox.created_at ASC, outbox.id ASC
    LIMIT p_limit
    FOR UPDATE SKIP LOCKED
  LOOP
    -- Quiet hours: adia sem queimar tentativa. Transacional e urgente
    -- nunca esperam (mesma regra do e-mail; push segue o mesmo contrato).
    IF v_item.category <> 'transactional' AND v_item.priority <> 'urgent' THEN
      SELECT private.quiet_hours_ends_at(
               preferences.quiet_hours_start,
               preferences.quiet_hours_end,
               preferences.quiet_hours_days,
               clock_timestamp())
        INTO v_quiet_ends_at
        FROM public.notification_preferences preferences
       WHERE preferences.user_id = v_item.recipient_user_id;
      IF v_quiet_ends_at IS NOT NULL THEN
        UPDATE private.notification_outbox
           SET available_at = v_quiet_ends_at,
               updated_at = clock_timestamp()
         WHERE id = v_item.id;
        v_deferred := v_deferred + 1;
        CONTINUE;
      END IF;
    END IF;

    v_attempt_count := v_item.attempt_count + 1;
    v_processed := v_processed + 1;

    UPDATE private.notification_outbox
    SET status = 'processing',
        attempt_count = v_attempt_count,
        locked_at = clock_timestamp(),
        locked_by = p_worker_id,
        updated_at = clock_timestamp()
    WHERE id = v_item.id;

    BEGIN
      v_notification_id := private.materialize_notification(
        v_item.recipient_user_id,
        v_item.notification_type,
        v_item.category,
        v_item.priority,
        v_item.title,
        v_item.message,
        v_item.action_url,
        v_item.action_label,
        v_item.metadata,
        v_item.idempotency_key
      );

      UPDATE private.notification_outbox
      SET status = CASE
            WHEN v_notification_id IS NULL THEN 'suppressed'
            ELSE 'delivered'
          END,
          notification_id = v_notification_id,
          processed_at = clock_timestamp(),
          locked_at = NULL,
          locked_by = NULL,
          last_error = NULL,
          updated_at = clock_timestamp()
      WHERE id = v_item.id;

      IF v_notification_id IS NULL THEN
        v_suppressed := v_suppressed + 1;
      ELSE
        v_delivered := v_delivered + 1;
      END IF;
    EXCEPTION
      WHEN OTHERS THEN
        v_error := left(SQLSTATE || ': ' || SQLERRM, 1000);

        IF v_attempt_count >= v_item.max_attempts THEN
          UPDATE private.notification_outbox
          SET status = 'dead_letter',
              dead_lettered_at = clock_timestamp(),
              locked_at = NULL,
              locked_by = NULL,
              last_error = v_error,
              updated_at = clock_timestamp()
          WHERE id = v_item.id;
          v_dead_lettered := v_dead_lettered + 1;
        ELSE
          UPDATE private.notification_outbox
          SET status = 'pending',
              available_at = clock_timestamp() + make_interval(
                secs => least(
                  900,
                  5 * power(2, least(v_attempt_count - 1, 8))::INTEGER
                )
              ),
              locked_at = NULL,
              locked_by = NULL,
              last_error = v_error,
              updated_at = clock_timestamp()
          WHERE id = v_item.id;
          v_retried := v_retried + 1;
        END IF;
    END;
  END LOOP;

  RETURN jsonb_build_object(
    'processed', v_processed,
    'delivered', v_delivered,
    'suppressed', v_suppressed,
    'retried', v_retried,
    'dead_lettered', v_dead_lettered,
    'deferred', v_deferred,
    'worker_id', p_worker_id
  );
END;
$$;

REVOKE ALL ON FUNCTION private.process_notification_outbox(INTEGER, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.process_notification_outbox(INTEGER, TEXT)
  TO service_role;
