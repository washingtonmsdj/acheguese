-- Auditoria SOMENTE-LEITURA do historico de vagas antes do VALIDATE
-- (migration 20261212350000). Uma linha por constraint: quantas
-- linhas violam e ate 5 ids de exemplo. Cada predicado e a negacao
-- exata da CHECK correspondente da migration 20261212340000. Nao
-- altera nada: corrigir ou limpar (NULL) o canal de contato legado
-- e decisao de dados do admin/dono.
SELECT 'vagas_application_whatsapp_phone' AS constraint_name,
       count(*) AS violations,
       (SELECT array_agg(id) FROM (SELECT id FROM public.vagas WHERE application_whatsapp IS NOT NULL AND NOT (char_length(application_whatsapp) <= 32 AND application_whatsapp ~ '^\+?[0-9 ()-]+$' AND (char_length(regexp_replace(application_whatsapp, '[^0-9]', '', 'g')) IN (10, 11) OR (char_length(regexp_replace(application_whatsapp, '[^0-9]', '', 'g')) IN (12, 13) AND regexp_replace(application_whatsapp, '[^0-9]', '', 'g') LIKE '55%'))) LIMIT 5) e) AS sample_ids
FROM public.vagas WHERE application_whatsapp IS NOT NULL AND NOT (char_length(application_whatsapp) <= 32 AND application_whatsapp ~ '^\+?[0-9 ()-]+$' AND (char_length(regexp_replace(application_whatsapp, '[^0-9]', '', 'g')) IN (10, 11) OR (char_length(regexp_replace(application_whatsapp, '[^0-9]', '', 'g')) IN (12, 13) AND regexp_replace(application_whatsapp, '[^0-9]', '', 'g') LIKE '55%')));
SELECT 'vagas_application_phone_phone' AS constraint_name,
       count(*) AS violations,
       (SELECT array_agg(id) FROM (SELECT id FROM public.vagas WHERE application_phone IS NOT NULL AND NOT (char_length(application_phone) <= 32 AND application_phone ~ '^\+?[0-9 ()-]+$' AND (char_length(regexp_replace(application_phone, '[^0-9]', '', 'g')) IN (10, 11) OR (char_length(regexp_replace(application_phone, '[^0-9]', '', 'g')) IN (12, 13) AND regexp_replace(application_phone, '[^0-9]', '', 'g') LIKE '55%'))) LIMIT 5) e) AS sample_ids
FROM public.vagas WHERE application_phone IS NOT NULL AND NOT (char_length(application_phone) <= 32 AND application_phone ~ '^\+?[0-9 ()-]+$' AND (char_length(regexp_replace(application_phone, '[^0-9]', '', 'g')) IN (10, 11) OR (char_length(regexp_replace(application_phone, '[^0-9]', '', 'g')) IN (12, 13) AND regexp_replace(application_phone, '[^0-9]', '', 'g') LIKE '55%')));
SELECT 'vagas_application_email_format' AS constraint_name,
       count(*) AS violations,
       (SELECT array_agg(id) FROM (SELECT id FROM public.vagas WHERE application_email IS NOT NULL AND NOT (char_length(application_email) <= 254 AND application_email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' AND application_email !~ '[[:cntrl:]]') LIMIT 5) e) AS sample_ids
FROM public.vagas WHERE application_email IS NOT NULL AND NOT (char_length(application_email) <= 254 AND application_email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' AND application_email !~ '[[:cntrl:]]');
