-- Auditoria SOMENTE-LEITURA do historico de vagas antes do VALIDATE
-- (migration 20261212450000). Uma linha por constraint: quantas
-- linhas violam e ate 5 ids de exemplo. Cada predicado e a negacao
-- exata da CHECK correspondente da migration 20261212440000.
-- Nao altera nada: encurtar os textos de identidade/classificacao
-- legados e decisao de dados do admin/dono.
SELECT 'vagas_empresa_nome_length' AS constraint_name,
       count(*) AS violations,
       (SELECT array_agg(id) FROM (SELECT id FROM public.vagas WHERE char_length(empresa_nome) > 100 LIMIT 5) e) AS sample_ids
FROM public.vagas WHERE char_length(empresa_nome) > 100;
SELECT 'vagas_categoria_length' AS constraint_name,
       count(*) AS violations,
       (SELECT array_agg(id) FROM (SELECT id FROM public.vagas WHERE categoria IS NOT NULL AND char_length(categoria) > 100 LIMIT 5) e) AS sample_ids
FROM public.vagas WHERE categoria IS NOT NULL AND char_length(categoria) > 100;
SELECT 'vagas_subcategoria_length' AS constraint_name,
       count(*) AS violations,
       (SELECT array_agg(id) FROM (SELECT id FROM public.vagas WHERE subcategoria IS NOT NULL AND char_length(subcategoria) > 100 LIMIT 5) e) AS sample_ids
FROM public.vagas WHERE subcategoria IS NOT NULL AND char_length(subcategoria) > 100;
SELECT 'vagas_bairro_nome_length' AS constraint_name,
       count(*) AS violations,
       (SELECT array_agg(id) FROM (SELECT id FROM public.vagas WHERE bairro_nome IS NOT NULL AND char_length(bairro_nome) > 100 LIMIT 5) e) AS sample_ids
FROM public.vagas WHERE bairro_nome IS NOT NULL AND char_length(bairro_nome) > 100;
