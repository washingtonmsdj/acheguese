-- CHECKs anti-NaN de dinheiro de cardapio (onda 25 da lane de
-- pagamentos).
--
-- Causa raiz: as tabelas de cardapio nasceram da linhagem com
-- CHECKs parciais -- menu_items.base_price >= 0 e
-- menu_item_addons.price >= 0 (20260418040000), mas
-- menu_item_variants.price_adjustment sem CHECK nenhuma. O buraco
-- comum: no Postgres, o NaN de numeric e MAIOR que qualquer numero,
-- entao `NaN >= 0` e verdadeiro e a CHECK existente aceita NaN --
-- e o app lia/gravava esses valores crus (MenuService com
-- `Number(...)` na leitura e insert/update sem validacao). Um preco
-- NaN vira exibicao quebrada, soma NaN no carrinho e total
-- corrompido. A onda 25 fechou leitura/escrita no app (SSOT
-- menuMoney fail-closed, sobre o parseFareMoney); esta migration
-- fecha o banco contra NaN nas tres colunas de dinheiro do
-- cardapio. >2 casas nao chega ao banco (DECIMAL(10,2) arredonda)
-- -- quem recusa >2 casas sem arredondar em silencio e o app.
--
-- NOT VALID: vale para toda escrita nova sem travar o deploy se
-- houver linha historica com NaN; o saneamento do legado segue o
-- ciclo das ondas 8/21/23/24 -- auditoria somente-leitura
-- (tools/supabase/audit-menu-money-constraints.sql), correcao das
-- linhas apontadas e VALIDATE CONSTRAINT na migration
-- 20261212260000, que falha fechado se o historico ainda estiver
-- sujo. Nenhuma correcao de saneamento roda aqui: preco historico
-- e decisao de dados do admin/empresa.

ALTER TABLE public.menu_items
  ADD CONSTRAINT menu_items_base_price_not_nan
    CHECK (base_price <> 'NaN'::numeric) NOT VALID;

ALTER TABLE public.menu_item_addons
  ADD CONSTRAINT menu_item_addons_price_not_nan
    CHECK (price <> 'NaN'::numeric) NOT VALID;

ALTER TABLE public.menu_item_variants
  ADD CONSTRAINT menu_item_variants_price_adjustment_not_nan
    CHECK (price_adjustment <> 'NaN'::numeric) NOT VALID;
