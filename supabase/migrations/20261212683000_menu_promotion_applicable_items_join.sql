BEGIN;

-- Gastronomia: applicable_items de menu_promotions ganha tabela de
-- juncao (desenho registrado como decisao separada no patch de
-- escrita/admin de promocoes, 20261212682000).
--
-- Estado encontrado: applicable_items e UUID[] sem FK. O writer do
-- app (MenuPromotionService, patch irmao) confere a posse dos itens,
-- mas a escrita direta na API sob a policy do dono gravava item
-- inexistente ou de OUTRO negocio, duplicado, e apagar o item
-- deixava id pendurado no array para sempre. Array tambem nao
-- responde "quais promocoes valem para este item" sem varredura.
--
-- Desenho em fases, sem quebrar leitor/escritor atual:
--
-- FASE 1 (esta migration): public.menu_promotion_items vira a
-- relacao canonica (FKs com CASCADE, PK composta), e
-- menu_promotions.applicable_scope declara a semantica que o array
-- sozinho nao distingue:
--   'all'      = vale para todos os itens (array vazio legado);
--   'selected' = vale so para os itens da juncao; selected com
--                juncao vazia vale para NENHUM item (fail-closed),
--                nunca vira "todos" por acidente.
-- O array continua existindo como cache de compatibilidade
-- (leitores atuais, get_active_promotions e snapshots nao mudam),
-- sincronizado por trigger nos dois sentidos:
--   escrita no array  -> valida posse e espelha na juncao;
--   escrita na juncao -> espelha no array (incremental, preserva
--                        ids legados divergentes ate a limpeza).
-- Escrita direta com item de outro negocio/inexistente passa a
-- reprovar no banco (23514), nao so no writer do app.
--
-- Backfill honesto: so entram na juncao ids que existem E pertencem
-- ao negocio da promocao. Id legado invalido NAO e apagado do array
-- em silencio nem promovido a "todos": a promocao nasce 'selected'
-- (array nao-vazio) com a juncao parcial, e a divergencia fica
-- auditavel pela consulta abaixo. Qualquer escrita posterior nas
-- colunas applicable_* daquela promocao reprova ate o dono limpar
-- o array -- limpeza e decisao de dados, nao efeito colateral.
--
--   SELECT p.id AS promotion_id, item_id
--   FROM public.menu_promotions p
--   CROSS JOIN LATERAL unnest(coalesce(p.applicable_items, '{}'))
--     AS item_id
--   WHERE NOT EXISTS (
--     SELECT 1
--     FROM public.menu_items mi
--     JOIN public.menu_categories mc ON mc.id = mi.category_id
--     JOIN public.menus m ON m.id = mc.menu_id
--     WHERE mi.id = item_id AND m.business_id = p.business_id
--   );
--
-- FASE 2 (migration propria, depois da auditoria acima zerada e do
-- writer/leitor do app apontando para juncao+scope): regenerar
-- types.generated, trocar getActiveMenuPromotions/MenuPromotionService
-- para ler/gravar a juncao, e so entao DROP da coluna
-- applicable_items e dos triggers de sincronia. Dropar o array
-- nesta migration quebraria clientes e RPCs vigentes e destruiria
-- a evidencia dos ids legados divergentes.
--
-- Funcoes de trigger sao SECURITY DEFINER revogadas de todo papel
-- de navegador: sincronia/validacao nao pode depender da RLS do
-- ator (admin apagando item de negocio que nao gerencia deixaria o
-- cache divergente em silencio). Cada uma e estreita: so valida
-- posse ou espelha array<->juncao da propria promocao.
--
-- Invariante de negocio: item da juncao pertence ao negocio da
-- promocao (menu_items -> menu_categories -> menus.business_id).
-- Nao ha FK composta possivel sem denormalizar business_id pela
-- cadeia inteira, entao a invariante e trigger: valida na escrita
-- da promocao, na escrita da juncao e bloqueia mover item/categoria/
-- menu para outro negocio enquanto houver promocao apontando.

CREATE TABLE public.menu_promotion_items (
  promotion_id UUID NOT NULL
    REFERENCES public.menu_promotions(id) ON DELETE CASCADE,
  menu_item_id UUID NOT NULL
    REFERENCES public.menu_items(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (promotion_id, menu_item_id)
);

CREATE INDEX menu_promotion_items_menu_item_idx
  ON public.menu_promotion_items (menu_item_id);

COMMENT ON TABLE public.menu_promotion_items IS
  'Relacao canonica promocao->itens aplicaveis (fase 1). Sem linhas + applicable_scope=all vale para todos; sem linhas + selected vale para nenhum.';

ALTER TABLE public.menu_promotions
  ADD COLUMN IF NOT EXISTS applicable_scope TEXT NOT NULL DEFAULT 'all'
    CONSTRAINT menu_promotions_applicable_scope_check
    CHECK (applicable_scope IN ('all', 'selected'));

COMMENT ON COLUMN public.menu_promotions.applicable_scope IS
  'all = todos os itens; selected = somente menu_promotion_items (vazio = nenhum, fail-closed).';
COMMENT ON COLUMN public.menu_promotions.applicable_items IS
  'Cache de compatibilidade sincronizado por trigger com menu_promotion_items; remocao e fase 2, apos auditoria de ids legados divergentes.';

-- Backfill do escopo: array nao-vazio legado e selecao explicita,
-- mesmo que todos os ids sejam invalidos (selected vazio = nenhum).
UPDATE public.menu_promotions
SET applicable_scope = 'selected'
WHERE coalesce(cardinality(applicable_items), 0) > 0;

-- Backfill da juncao: somente ids existentes do proprio negocio.
INSERT INTO public.menu_promotion_items (promotion_id, menu_item_id)
SELECT p.id, item_id
FROM public.menu_promotions p
CROSS JOIN LATERAL unnest(coalesce(p.applicable_items, '{}')) AS item_id
JOIN public.menu_items mi ON mi.id = item_id
JOIN public.menu_categories mc ON mc.id = mi.category_id
JOIN public.menus m ON m.id = mc.menu_id
  AND m.business_id = p.business_id
ON CONFLICT (promotion_id, menu_item_id) DO NOTHING;

-- ------------------------------------------------------------------
-- Validacao + normalizacao da escrita no array (legado e writer).
-- pg_trigger_depth() > 1 = escrita originada pela sincronia da
-- juncao, que ja validou e mantem scope/array coerentes.
-- ------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.validate_menu_promotion_applicable_items()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF pg_catalog.pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  NEW.applicable_items := coalesce(NEW.applicable_items, '{}');

  -- Conjunto, nao lista: duplicado normaliza para uma ocorrencia.
  SELECT coalesce(pg_catalog.array_agg(DISTINCT item_id ORDER BY item_id), '{}')
  INTO NEW.applicable_items
  FROM pg_catalog.unnest(NEW.applicable_items) AS item_id;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.unnest(NEW.applicable_items) AS item_id
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.menu_items mi
      JOIN public.menu_categories mc ON mc.id = mi.category_id
      JOIN public.menus m ON m.id = mc.menu_id
      WHERE mi.id = item_id
        AND m.business_id = NEW.business_id
    )
  ) THEN
    RAISE EXCEPTION
      'menu_promotions.applicable_items contains an item outside the promotion business'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- scope explicito 'selected' e respeitado inclusive vazio
    -- (nenhum item); nos demais casos o array manda.
    IF NEW.applicable_scope <> 'selected' THEN
      NEW.applicable_scope := CASE
        WHEN pg_catalog.cardinality(NEW.applicable_items) > 0
          THEN 'selected'
        ELSE 'all'
      END;
    END IF;
  ELSIF NEW.applicable_items IS DISTINCT FROM OLD.applicable_items THEN
    -- Escrita legada no array: vazio = todos, nao-vazio = selecao.
    -- Para "nenhum item", o caminho e scope='selected' ou apagar
    -- as linhas da juncao, nao esvaziar o array.
    NEW.applicable_scope := CASE
      WHEN pg_catalog.cardinality(NEW.applicable_items) > 0
        THEN 'selected'
      ELSE 'all'
    END;
  ELSIF NEW.applicable_scope = 'all' THEN
    -- Alternar para 'all' pelo scope limpa o conjunto.
    NEW.applicable_items := '{}';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.validate_menu_promotion_applicable_items()
FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS validate_menu_promotion_applicable_items
ON public.menu_promotions;
CREATE TRIGGER validate_menu_promotion_applicable_items
BEFORE INSERT OR UPDATE OF applicable_items, applicable_scope, business_id
ON public.menu_promotions
FOR EACH ROW
EXECUTE FUNCTION private.validate_menu_promotion_applicable_items();

-- Espelho array -> juncao.
CREATE OR REPLACE FUNCTION private.sync_menu_promotion_items_from_array()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF pg_catalog.pg_trigger_depth() > 1 THEN
    RETURN NULL;
  END IF;

  DELETE FROM public.menu_promotion_items
  WHERE promotion_id = NEW.id
    AND menu_item_id <> ALL (coalesce(NEW.applicable_items, '{}'));

  INSERT INTO public.menu_promotion_items (promotion_id, menu_item_id)
  SELECT NEW.id, item_id
  FROM pg_catalog.unnest(coalesce(NEW.applicable_items, '{}')) AS item_id
  ON CONFLICT (promotion_id, menu_item_id) DO NOTHING;

  RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION private.sync_menu_promotion_items_from_array()
FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS sync_menu_promotion_items_from_array
ON public.menu_promotions;
CREATE TRIGGER sync_menu_promotion_items_from_array
AFTER INSERT OR UPDATE OF applicable_items, applicable_scope, business_id
ON public.menu_promotions
FOR EACH ROW
EXECUTE FUNCTION private.sync_menu_promotion_items_from_array();

-- Validacao da escrita direta na juncao (fase 2 e API).
CREATE OR REPLACE FUNCTION private.validate_menu_promotion_item_business()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.menu_promotions p
    JOIN public.menu_items mi ON mi.id = NEW.menu_item_id
    JOIN public.menu_categories mc ON mc.id = mi.category_id
    JOIN public.menus m ON m.id = mc.menu_id
    WHERE p.id = NEW.promotion_id
      AND m.business_id = p.business_id
  ) THEN
    RAISE EXCEPTION
      'menu_promotion_items item does not belong to the promotion business'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.validate_menu_promotion_item_business()
FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS validate_menu_promotion_item_business
ON public.menu_promotion_items;
CREATE TRIGGER validate_menu_promotion_item_business
BEFORE INSERT OR UPDATE ON public.menu_promotion_items
FOR EACH ROW
EXECUTE FUNCTION private.validate_menu_promotion_item_business();

-- Espelho juncao -> array, incremental: nao apaga id legado
-- divergente do array em silencio; a limpeza e explicita.
CREATE OR REPLACE FUNCTION private.sync_menu_promotion_array_from_items()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF pg_catalog.pg_trigger_depth() > 1 THEN
    RETURN NULL;
  END IF;

  IF TG_OP IN ('DELETE', 'UPDATE') THEN
    -- EXISTS protege o CASCADE de apagar a promocao: a linha pai
    -- ja saiu e nao ha cache para atualizar.
    UPDATE public.menu_promotions
    SET applicable_items =
      pg_catalog.array_remove(coalesce(applicable_items, '{}'), OLD.menu_item_id)
    WHERE id = OLD.promotion_id;
  END IF;

  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    UPDATE public.menu_promotions
    SET applicable_items = CASE
          WHEN NEW.menu_item_id = ANY (coalesce(applicable_items, '{}'))
            THEN applicable_items
          ELSE pg_catalog.array_append(
            coalesce(applicable_items, '{}'), NEW.menu_item_id)
        END,
        applicable_scope = 'selected'
    WHERE id = NEW.promotion_id;
  END IF;

  RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION private.sync_menu_promotion_array_from_items()
FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS sync_menu_promotion_array_from_items
ON public.menu_promotion_items;
CREATE TRIGGER sync_menu_promotion_array_from_items
AFTER INSERT OR UPDATE OR DELETE ON public.menu_promotion_items
FOR EACH ROW
EXECUTE FUNCTION private.sync_menu_promotion_array_from_items();

-- Mover item/categoria/menu para outro negocio nao pode deixar
-- promocao apontando para item alheio: bloqueia enquanto houver
-- juncao afetada (remover da promocao primeiro e o caminho).
CREATE OR REPLACE FUNCTION private.guard_menu_promotion_item_business_move()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_new_business_id UUID;
  v_blocked BOOLEAN := FALSE;
BEGIN
  IF TG_TABLE_NAME = 'menu_items' THEN
    SELECT m.business_id INTO v_new_business_id
    FROM public.menu_categories mc
    JOIN public.menus m ON m.id = mc.menu_id
    WHERE mc.id = NEW.category_id;

    SELECT EXISTS (
      SELECT 1
      FROM public.menu_promotion_items j
      JOIN public.menu_promotions p ON p.id = j.promotion_id
      WHERE j.menu_item_id = OLD.id
        AND p.business_id IS DISTINCT FROM v_new_business_id
    ) INTO v_blocked;
  ELSIF TG_TABLE_NAME = 'menu_categories' THEN
    SELECT m.business_id INTO v_new_business_id
    FROM public.menus m
    WHERE m.id = NEW.menu_id;

    SELECT EXISTS (
      SELECT 1
      FROM public.menu_promotion_items j
      JOIN public.menu_promotions p ON p.id = j.promotion_id
      JOIN public.menu_items mi ON mi.id = j.menu_item_id
      WHERE mi.category_id = OLD.id
        AND p.business_id IS DISTINCT FROM v_new_business_id
    ) INTO v_blocked;
  ELSIF TG_TABLE_NAME = 'menus' THEN
    v_new_business_id := NEW.business_id;

    SELECT EXISTS (
      SELECT 1
      FROM public.menu_promotion_items j
      JOIN public.menu_promotions p ON p.id = j.promotion_id
      JOIN public.menu_items mi ON mi.id = j.menu_item_id
      JOIN public.menu_categories mc ON mc.id = mi.category_id
      WHERE mc.menu_id = OLD.id
        AND p.business_id IS DISTINCT FROM v_new_business_id
    ) INTO v_blocked;
  END IF;

  IF v_blocked THEN
    RAISE EXCEPTION
      'menu move would leave a promotion pointing at another business item'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.guard_menu_promotion_item_business_move()
FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS guard_menu_promotion_item_business_move
ON public.menu_items;
CREATE TRIGGER guard_menu_promotion_item_business_move
BEFORE UPDATE OF category_id ON public.menu_items
FOR EACH ROW
EXECUTE FUNCTION private.guard_menu_promotion_item_business_move();

DROP TRIGGER IF EXISTS guard_menu_promotion_item_business_move
ON public.menu_categories;
CREATE TRIGGER guard_menu_promotion_item_business_move
BEFORE UPDATE OF menu_id ON public.menu_categories
FOR EACH ROW
EXECUTE FUNCTION private.guard_menu_promotion_item_business_move();

DROP TRIGGER IF EXISTS guard_menu_promotion_item_business_move
ON public.menus;
CREATE TRIGGER guard_menu_promotion_item_business_move
BEFORE UPDATE OF business_id ON public.menus
FOR EACH ROW
EXECUTE FUNCTION private.guard_menu_promotion_item_business_move();

-- RLS espelha a promocao: leitura publica so de promocao visivel
-- (ativa na janela, pela policy de menu_promotions) ou do dono;
-- escrita so de quem gerencia o perfil do negocio, e somente com
-- item do mesmo negocio. Sem UPDATE: trocar o conjunto e
-- DELETE + INSERT, cada linha sincronizando o cache.
ALTER TABLE public.menu_promotion_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Promotion items viewable with promotion"
ON public.menu_promotion_items;
CREATE POLICY "Promotion items viewable with promotion"
ON public.menu_promotion_items
FOR SELECT
TO anon, authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.menu_promotions p
    WHERE p.id = menu_promotion_items.promotion_id
  )
);

DROP POLICY IF EXISTS "Owners insert own promotion items"
ON public.menu_promotion_items;
CREATE POLICY "Owners insert own promotion items"
ON public.menu_promotion_items
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.menu_promotions p
    JOIN public.business_data bd ON bd.id = p.business_id
    JOIN public.menu_items mi ON mi.id = menu_promotion_items.menu_item_id
    JOIN public.menu_categories mc ON mc.id = mi.category_id
    JOIN public.menus m ON m.id = mc.menu_id
    WHERE p.id = menu_promotion_items.promotion_id
      AND m.business_id = p.business_id
      AND private.can_manage_profile(bd.profile_id)
  )
);

DROP POLICY IF EXISTS "Owners delete own promotion items"
ON public.menu_promotion_items;
CREATE POLICY "Owners delete own promotion items"
ON public.menu_promotion_items
FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.menu_promotions p
    JOIN public.business_data bd ON bd.id = p.business_id
    JOIN public.menu_items mi ON mi.id = menu_promotion_items.menu_item_id
    JOIN public.menu_categories mc ON mc.id = mi.category_id
    JOIN public.menus m ON m.id = mc.menu_id
    WHERE p.id = menu_promotion_items.promotion_id
      AND m.business_id = p.business_id
      AND private.can_manage_profile(bd.profile_id)
  )
);

REVOKE ALL PRIVILEGES ON TABLE public.menu_promotion_items
FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.menu_promotion_items TO anon, authenticated;
GRANT INSERT, DELETE ON TABLE public.menu_promotion_items TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.menu_promotion_items TO service_role;

DO $verify$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'menu_promotion_items'
      AND c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'menu_promotion_items RLS is not enabled';
  END IF;

  IF pg_catalog.has_table_privilege('anon', 'public.menu_promotion_items', 'INSERT')
     OR pg_catalog.has_table_privilege('anon', 'public.menu_promotion_items', 'DELETE')
     OR pg_catalog.has_table_privilege('authenticated', 'public.menu_promotion_items', 'UPDATE') THEN
    RAISE EXCEPTION 'menu_promotion_items browser grants are wider than designed';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.menu_promotion_items j
    JOIN public.menu_promotions p ON p.id = j.promotion_id
    JOIN public.menu_items mi ON mi.id = j.menu_item_id
    JOIN public.menu_categories mc ON mc.id = mi.category_id
    JOIN public.menus m ON m.id = mc.menu_id
    WHERE m.business_id <> p.business_id
  ) THEN
    RAISE EXCEPTION 'menu_promotion_items backfill crossed a business boundary';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.menu_promotions
    WHERE coalesce(pg_catalog.cardinality(applicable_items), 0) > 0
      AND applicable_scope <> 'selected'
  ) THEN
    RAISE EXCEPTION 'non-empty applicable_items was not backfilled as selected';
  END IF;
END;
$verify$;

COMMIT;
