-- Vagas onda 9 + fusao onda 12: CHECK de salario_texto na tabela vagas.
-- A tabela nasceu (20260416110000) sem nenhuma CHECK de remuneracao e
-- salario_texto em branco entrava por escrita direta na API.
--
-- FUSAO (onda 12): as CHECKs de valores/faixa desta migration
-- (vagas_salario_min_nonnegative, vagas_salario_max_nonnegative,
-- vagas_salario_range_ordered) foram APOSENTADAS antes de qualquer deploy:
-- duplicavam vagas_salario_valores_validos e vagas_salario_faixa_coerente
-- da migration 20261212200000 (lane classificados, que ainda cobre o modo
-- com vagas_salario_modo_coerente). Conjunto unico de salario no banco =
-- 20261212200000 (valores/faixa/modo/quantidade) + esta (texto).
-- NOT VALID protege a escrita nova sem travar o deploy por historico
-- sujo; a auditoria somente-leitura
-- (tools/supabase/audit-vagas-salary-constraints.sql) aponta o legado e a
-- migration 20261212220000 faz o VALIDATE fail-closed.

ALTER TABLE public.vagas
  ADD CONSTRAINT vagas_salario_texto_nonblank
  CHECK (salario_texto IS NULL OR (length(btrim(salario_texto)) > 0 AND length(salario_texto) <= 120)) NOT VALID;
