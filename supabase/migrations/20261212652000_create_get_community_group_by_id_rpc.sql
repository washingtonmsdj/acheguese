-- Onda 11 comunidade: reconciliacao app x banco da RPC de detalhe de grupo.
--
-- Auditoria da linhagem inteira (todas as migrations + src):
--   * O app chama public.get_community_group_by_id desde
--     src/core/social/services/GroupService.ts (getGroupById), consumido
--     por useGroupDetail -> GrupoDetailPage.
--   * A funcao NAO existia em nenhuma migration: no banco real a chamada
--     falha (PGRST202), o servico captura o erro e devolve null, e a
--     pagina de detalhe mostra "Grupo nao encontrado" para todo grupo.
--   * A RPC irma public.list_community_groups_page
--     (20260713134000) ja define o contrato canonico de leitura de
--     grupos: JSONB, SECURITY INVOKER (RLS vale), somente
--     status = 'active', criador aninhado em "profile".
--   * A tabela public.groups NAO tem coluna de capa, cidade ou bairro
--     (a localidade canonica e location_id -> locations.id); o tipo
--     Group do app declara esses campos, que so podem nascer null.
--
-- Decisao: criar a RPC na linhagem com o MESMO contrato da lista (um
-- objeto JSONB por grupo, mesmas chaves), em vez de trocar o app por
-- uma query direta divergente — CommunityGroupsService.getGroupById
-- (query direta) segue existindo pra lista/administracao; o detalhe
-- publico passa a ter a funcao que o app sempre chamou.
--   * SECURITY INVOKER + filtro status = 'active': grupo inativo,
--     removido ou inexistente devolve NULL (fail-closed, igual a
--     policy "Active groups viewable" e a RPC de lista).
--   * Sem o contador de publicacoes de grupo no retorno: o campo foi
--     aposentado na onda 10 (sem coluna/fonte na linhagem).

-- security-authority: public-rpc public.get_community_group_by_id
CREATE OR REPLACE FUNCTION public.get_community_group_by_id(
  p_group_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, private, pg_temp
AS $$
DECLARE
  v_group JSONB;
BEGIN
  IF p_group_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT jsonb_build_object(
    'id', community_group.id,
    'name', community_group.name,
    'description', community_group.description,
    'category', community_group.category,
    'members_count', community_group.members_count,
    'created_at', community_group.created_at,
    'created_by', community_group.created_by,
    'avatar_url', community_group.avatar_url,
    'is_private', community_group.is_private,
    'location_id', community_group.location_id,
    'visibility', community_group.visibility,
    'join_policy', community_group.join_policy,
    'posting_policy', community_group.posting_policy,
    'member_visibility', community_group.member_visibility,
    'media_policy', community_group.media_policy,
    'rules', community_group.rules,
    'capabilities', community_group.capabilities,
    'type', community_group.type,
    'status', community_group.status,
    'tags', community_group.tags,
    'slug', community_group.slug,
    'updated_at', community_group.updated_at,
    'profile', CASE
      WHEN creator.id IS NULL THEN NULL
      ELSE jsonb_build_object(
        'name', creator.name,
        'avatar_url', creator.avatar_url
      )
    END
  )
  INTO v_group
  FROM public.groups community_group
  LEFT JOIN public.profiles creator ON creator.id = community_group.created_by
  WHERE community_group.id = p_group_id
    AND community_group.status::TEXT = 'active';

  RETURN v_group;
END;
$$;

REVOKE ALL ON FUNCTION public.get_community_group_by_id(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_community_group_by_id(UUID)
  TO anon, authenticated;

COMMENT ON FUNCTION public.get_community_group_by_id(UUID) IS
  'Single active community group by id, same JSONB contract as list_community_groups_page. Returns NULL when the group does not exist or is not active.';
