-- Pagina publica da empresa nao abre para visitante.
--
-- Defeito medido em producao em 26/12/2026, sem login:
--   POST /rest/v1/rpc/get_public_business_snapshot_by_slug -> 401
--   (permission denied for table business_data)
--
-- Causa: 20260826003019 fez os dois snapshots publicos lerem o modelo publico
-- (public_business_search) e fechou business_data para anon. 20261113090500
-- recriou as funcoes a partir de um texto anterior e devolveu a leitura para
-- business_data. Como sao SECURITY INVOKER, so abrem para quem tem conta.
--
-- Correcao: a mesma troca de 20260826003019. O que NAO muda:
--   * as funcoes seguem SECURITY INVOKER, com os mesmos GRANTs;
--   * business_data continua fechada para anon;
--   * telefone, WhatsApp e e-mail continuam fora do snapshot.
--
-- Junto: o endereco das empresas do levantamento do bairro (ja publico no
-- portal) passa a ir no modelo publico enquanto ninguem assumiu a pagina.
-- Depois de assumida, vale a regra de endereco de qualquer empresa.
--
-- Reversao: reexecutar as definicoes de 20261113090500 e 20261113090000.

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $rewrite$
DECLARE
  item record;
  v_oid oid;
  v_definition text;
BEGIN
  FOR item IN
    SELECT * FROM (VALUES
      ('public.get_public_business_snapshot_by_slug(text,text,text,text)',
       'FROM business_data bd',
       'FROM public.public_business_search bd'),
      ('public.get_public_gastronomy_snapshot_by_slug(text,text,text,text)',
       'FROM business_data bd',
       'FROM public.public_business_search bd'),
      ('private.sync_public_business_search_row()',
       '''neighborhood'', NEW.metadata->''neighborhood'',',
       '''neighborhood'', NEW.metadata->''neighborhood'', ''business_address'', CASE WHEN NEW.metadata->>''custody_status'' = ''directory_unclaimed'' THEN NEW.metadata->''business_address'' END,')
    ) AS rewrite(signature, old_text, new_text)
  LOOP
    v_oid := to_regprocedure(item.signature);
    IF v_oid IS NULL THEN
      RAISE EXCEPTION 'public_snapshot_function_missing: %', item.signature;
    END IF;

    v_definition := pg_get_functiondef(v_oid);
    CONTINUE WHEN strpos(v_definition, item.new_text) > 0;
    IF strpos(v_definition, item.old_text) = 0 THEN
      RAISE EXCEPTION 'public_snapshot_function_unexpected_source: %', item.signature;
    END IF;
    EXECUTE replace(v_definition, item.old_text, item.new_text);
  END LOOP;
END
$rewrite$;

UPDATE public.public_business_search AS search
SET metadata = search.metadata
  || jsonb_build_object('business_address', business.metadata->'business_address')
FROM public.business_data AS business
WHERE business.id = search.id
  AND business.metadata->>'custody_status' = 'directory_unclaimed'
  AND business.metadata ? 'business_address'
  AND search.metadata->'business_address' IS DISTINCT FROM business.metadata->'business_address';

DO $verify$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc AS p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN (
        'get_public_business_snapshot_by_slug',
        'get_public_gastronomy_snapshot_by_slug'
      )
      AND (p.prosecdef OR p.prosrc ~* 'from\s+(public\.)?business_data\s')
  ) THEN
    RAISE EXCEPTION 'public_snapshot_functions_still_read_private_table';
  END IF;
  IF has_any_column_privilege('anon', 'public.business_data', 'SELECT') THEN
    RAISE EXCEPTION 'business_data_must_stay_closed_to_anon';
  END IF;
END
$verify$;

COMMIT;

NOTIFY pgrst, 'reload schema';
