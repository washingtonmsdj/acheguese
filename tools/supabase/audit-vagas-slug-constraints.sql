-- Auditoria SOMENTE-LEITURA do historico de vagas antes do VALIDATE
-- (migration 20261212470000). Uma linha por constraint: quantas
-- linhas violam e ate 5 ids de exemplo. Cada predicado e a negacao
-- exata da CHECK correspondente da migration 20261212460000.
-- Nao altera nada: corrigir slugs legados fora do formato muda a
-- URL canonica publicada da vaga — e decisao de dados do
-- admin/dono, nunca desta auditoria.
SELECT 'vagas_slug_format' AS constraint_name,
       count(*) AS violations,
       (SELECT array_agg(id) FROM (SELECT id FROM public.vagas WHERE slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' OR char_length(slug) > 230 LIMIT 5) e) AS sample_ids
FROM public.vagas WHERE slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' OR char_length(slug) > 230;
