-- Auditoria SOMENTE-LEITURA do historico de candidaturas antes do
-- VALIDATE (migration 20261212330000). Uma linha por constraint:
-- quantas linhas violam e ate 5 ids de exemplo. O predicado e a
-- negacao exata da CHECK da migration 20261212320000. Nao altera nada:
-- corrigir ou limpar (NULL) o link de curriculo legado de candidatura
-- e decisao de dados do admin/dono.
SELECT 'vaga_applications_curriculo_url_http' AS constraint_name,
       count(*) AS violations,
       (SELECT array_agg(id) FROM (SELECT id FROM public.vaga_applications WHERE curriculo_url IS NOT NULL AND NOT (char_length(curriculo_url) <= 2048 AND curriculo_url ~* '^https?://[^[:space:][:cntrl:]/?#@]+(:[0-9]+)?([/?#][^[:space:][:cntrl:]]*)?$') LIMIT 5) e) AS sample_ids
FROM public.vaga_applications WHERE curriculo_url IS NOT NULL AND NOT (char_length(curriculo_url) <= 2048 AND curriculo_url ~* '^https?://[^[:space:][:cntrl:]/?#@]+(:[0-9]+)?([/?#][^[:space:][:cntrl:]]*)?$');
