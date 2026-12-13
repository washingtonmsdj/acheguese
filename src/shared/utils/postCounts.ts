/**
 * Barreiras puras dos contadores de engajamento da comunidade (onda 5).
 *
 * `likes_count`/`comments_count`/`confirmations_count` chegavam crus do
 * banco e dos caches otimistas: negativo aparecia na tela ("-3 curtidas"),
 * fracionário aparecia como "2.5 comentários" e NaN envenenava somas,
 * ordenações e o score do feed (comparação com NaN devolve sempre falso e a
 * lista parava de ordenar). Aqui o dado sujo vira ausência segura (0), sem
 * inventar número nenhum: contador válido é inteiro finito >= 0.
 */

export function sanitizePostCount(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return 0;
  }
  return Math.floor(value);
}

export interface PostCounts {
  likes_count: number;
  comments_count: number;
  confirmations_count: number;
}

export interface GroupCounts {
  members_count: number;
}

/**
 * Contador de grupo (onda 8): `members_count` de `groups` passava cru
 * ou com guardas fracas (`|| 0`, `?? 0`, `Number.isFinite` sem piso) —
 * negativo aparecia como "-3 membros" e NaN envenenava o selo de
 * popular. Mesma barreira dos posts: inteiro finito >= 0, resto vira
 * 0 sem inventar número. A fonte é sadia: coluna real mantida pela
 * trigger `private.sync_group_members_count` (20260713134000).
 *
 * Onda 10: `posts_count` de grupo foi aposentado. A auditoria da
 * linhagem provou que ele não tem fonte possível: nenhuma migration
 * cria a coluna em `groups` (0 ocorrências de `posts_count` em
 * `supabase/migrations`), `public.posts` não tem `group_id` (post é
 * do feed territorial, não de grupo — o conteúdo de grupo é mensagem
 * de chat em `group_messages_new`, outra entidade) e nenhuma RPC o
 * devolve (a de lista, `list_community_groups_page`, retorna só
 * `members_count`). O app exibia um 0 fantasma (estatística do topo
 * da lista, métrica "Posts" do detalhe) — número sem fonte não se
 * saneia, se aposenta. Se um dia existir post de grupo de verdade
 * (coluna/tabela na linhagem + mantenedor), o campo volta pelo mesmo
 * caminho do `members_count`.
 */
export function resolveGroupCounts(source: {
  members_count?: unknown;
}): GroupCounts {
  return {
    members_count: sanitizePostCount(source.members_count),
  };
}

export function resolvePostCounts(source: {
  likes_count?: unknown;
  comments_count?: unknown;
  confirmations_count?: unknown;
}): PostCounts {
  return {
    likes_count: sanitizePostCount(source.likes_count),
    comments_count: sanitizePostCount(source.comments_count),
    confirmations_count: sanitizePostCount(source.confirmations_count),
  };
}

/**
 * Próximo contador de curtidas num toggle otimista: parte sempre do valor
 * saneado — curtir soma 1, descurtir subtrai 1 sem passar de 0. Um contador
 * sujo (NaN/negativo/fracionário) nunca se propaga pro cache.
 */
export function nextLikeCount(current: unknown, isLiked: boolean): number {
  const base = sanitizePostCount(current);
  return isLiked ? Math.max(0, base - 1) : base + 1;
}

/**
 * Upvotes (apoio) de civic report: o `upvotes` do `CivicReportData` e o
 * `support_count`/`new_count` das issues cívicas passam pela barreira
 * `sanitizePostCount` nas fronteiras (adapter, serviços e hooks) —
 * negativo/fracionário/NaN nunca chega na tela.
 *
 * O antigo `nextUpvoteCount` (+1 local a cada clique, sem toggle e sem
 * persistência) foi aposentado na onda 7: o apoio do post cívico do feed
 * agora é o engajamento real do post (toggle via PostEngagementService,
 * contador `nextLikeCount`), e o apoio da issue cívica usa o toggle da RPC
 * `toggle_community_issue_support` — nenhum dos dois soma +1 local.
 */
