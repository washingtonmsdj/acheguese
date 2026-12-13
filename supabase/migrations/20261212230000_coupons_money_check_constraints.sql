-- CHECKs de desconto/contagem da tabela coupons (onda 24 da lane
-- de pagamentos).
--
-- Causa raiz: a tabela public.coupons tambem NAO nasceu da linhagem
-- de migrations deste repo -- varredura nas migrations (base 465e1d6
-- + ondas 1-23) nao encontra nenhuma criacao dela; so policies a
-- referenciam (20260719120000 e 20260826013012). O contrato de
-- colunas so existe nos tipos gerados e nos servicos
-- (AdminCouponsService e business.admin). O desconto e TEXTO livre
-- (`desconto`) com significado dado por `tipo` ("porcentagem",
-- "valor" ou "brinde") e o banco nao garantia nada: escrita direta
-- na API gravava "150%" de desconto, valor negativo, usos negativos
-- (que SUBTRAIAM do total de usos nas estatisticas) e usos acima do
-- maximo. A onda 24 fechou a leitura/escrita no app (SSOT
-- couponDiscount fail-closed); esta migration fecha o banco.
--
-- Esta migration NAO cria a tabela: inventar a criacao dela aqui
-- poderia divergir da tabela real de producao (colunas, tipos e
-- defaults desconhecidos fora dos tipos gerados). Se a tabela nao
-- existir neste banco, a migration falha nomeando a ausencia de
-- proposito -- criar a tabela e decisao separada do dono/admin.
--
-- NOT VALID: vale para toda escrita nova sem travar o deploy se
-- houver linha historica divergente; o saneamento do legado segue o
-- ciclo das ondas 8/21/23 -- auditoria somente-leitura
-- (tools/supabase/audit-coupons-money-constraints.sql), correcao das
-- linhas apontadas e VALIDATE CONSTRAINT na migration
-- 20261212240000, que falha fechado se o historico ainda estiver
-- sujo. Nenhuma correcao de saneamento roda aqui: desconto e limite
-- de cupom historico sao decisao de dados do admin.
--
-- Regra do desconto (espelho do SSOT couponDiscount do app):
-- - tipo "porcentagem": desconto precisa ser numero (com "%"
--   opcional e virgula ou ponto decimal) maior que 0 e <= 100;
-- - tipo "valor": desconto precisa ser dinheiro (com "R$" opcional)
--   maior que 0 com ate 2 casas;
-- - outro tipo/ausente ("brinde" etc.): desconto e texto livre de
--   exibicao, sem numero para validar (a coluna ja e NOT NULL).
-- max_usos = 0 segue o desenho de exibicao existente (admin trata 0
-- como sem limite ao exibir): usos <= max_usos so vale com
-- max_usos > 0.

DO $$
BEGIN
  IF to_regclass('public.coupons') IS NULL THEN
    RAISE EXCEPTION
      'tabela public.coupons ausente neste banco: ela nao nasceu da linhagem de migrations (drift fora da linhagem) -- crie a tabela por decisao do admin antes de aplicar as CHECKs da onda 24';
  END IF;
END;
$$;

ALTER TABLE public.coupons
  ADD CONSTRAINT coupons_usos_non_negative
    CHECK (usos IS NULL OR usos >= 0) NOT VALID,
  ADD CONSTRAINT coupons_max_usos_non_negative
    CHECK (max_usos IS NULL OR max_usos >= 0) NOT VALID,
  ADD CONSTRAINT coupons_usos_within_max
    CHECK (max_usos IS NULL OR max_usos = 0 OR usos IS NULL OR usos <= max_usos) NOT VALID,
  ADD CONSTRAINT coupons_discount_valid_for_type
    CHECK (
      tipo IS NULL
      OR lower(btrim(tipo)) NOT IN ('porcentagem', 'valor')
      OR (
        replace(
          regexp_replace(
            regexp_replace(btrim(desconto), '%\s*$', ''),
            '^[Rr]\$\s*', ''),
          ',', '.')
          ~ '^\d+(\.\d{1,2})?$'
        AND replace(
          regexp_replace(
            regexp_replace(btrim(desconto), '%\s*$', ''),
            '^[Rr]\$\s*', ''),
          ',', '.')::numeric > 0
        AND (
          lower(btrim(tipo)) <> 'porcentagem'
          OR replace(
            regexp_replace(
              regexp_replace(btrim(desconto), '%\s*$', ''),
              '^[Rr]\$\s*', ''),
            ',', '.')::numeric <= 100
        )
      )
    ) NOT VALID;
