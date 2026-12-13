-- Auditoria SOMENTE-LEITURA do historico de vagas antes do VALIDATE
-- (migration 20261212390000). Uma linha por constraint: quantas
-- linhas violam e ate 5 ids de exemplo. Cada predicado e a negacao
-- exata da CHECK correspondente da migration 20261212380000.
-- Nao altera nada: encurtar o meta titulo/descricao legado e
-- decisao de dados do admin/dono.
SELECT 'vagas_meta_title_length' AS constraint_name,
       count(*) AS violations,
       (SELECT array_agg(id) FROM (SELECT id FROM public.vagas WHERE meta_title IS NOT NULL AND char_length(meta_title) > 60 LIMIT 5) e) AS sample_ids
FROM public.vagas WHERE meta_title IS NOT NULL AND char_length(meta_title) > 60;
SELECT 'vagas_meta_description_length' AS constraint_name,
       count(*) AS violations,
       (SELECT array_agg(id) FROM (SELECT id FROM public.vagas WHERE meta_description IS NOT NULL AND char_length(meta_description) > 160 LIMIT 5) e) AS sample_ids
FROM public.vagas WHERE meta_description IS NOT NULL AND char_length(meta_description) > 160;
