-- CHECKs de dominio da escrita de public.menu_promotions
-- (gastronomia, promocao escrita/admin).
--
-- A tabela nasceu (20260418040000) so com discount_value >= 0 e
-- valid_until > valid_from; depois ganhou o CHECK nao-NaN
-- (20261212360000). O resto do dominio so existia — quando existia —
-- na leitura: percentual acima de 100, desconto zero, buy_x_get_y
-- fracionario ou menor que 2 e titulo em branco gravavam direto na
-- API sob a policy do dono e viravam promessa publica em
-- getActiveMenuPromotions. O writer do app (MenuPromotionService +
-- menuPromotionWrite) fecha a escrita canonica; estes CHECKs fecham
-- a escrita direta, no mesmo dominio.
--
-- NOT VALID: vale para toda escrita nova sem travar o apply se
-- houver linha historica divergente. Saneamento do legado e decisao
-- de dados do dono/admin (desconto historico nao se corrige em
-- silencio); VALIDATE CONSTRAINT entra em migration propria depois
-- da auditoria das linhas apontadas, no ciclo das ondas anteriores.
-- applicable_items continua sem FK (array de UUID): a posse dos
-- itens e conferida no writer; fechar no banco exigiria tabela de
-- juncao ou trigger — decisao de desenho separada, registrada aqui
-- para nao fingir que este CHECK resolve.

ALTER TABLE public.menu_promotions
  ADD CONSTRAINT menu_promotions_title_not_blank
    CHECK (btrim(title) <> '') NOT VALID,
  ADD CONSTRAINT menu_promotions_discount_domain
    CHECK (
      (discount_type = 'percentage'
        AND discount_value > 0 AND discount_value <= 100)
      OR (discount_type = 'fixed_amount' AND discount_value > 0)
      OR (discount_type = 'buy_x_get_y'
        AND discount_value >= 2
        AND discount_value = trunc(discount_value))
    ) NOT VALID;
