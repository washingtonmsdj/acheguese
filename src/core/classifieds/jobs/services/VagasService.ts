/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * VAGAS SERVICE — SSOT NÍVEL AAA
 * ═══════════════════════════════════════════════════════════════════════════════
 * 
 * Responsabilidade: Única fonte de verdade para vagas de emprego
 * 
 * Arquitetura:
 * - Métodos de listagem territorial com filtros avançados
 * - Busca por slug canônico (detalhe)
 * - Gestão de candidaturas tipadas
 * - Cache gerenciado pelos hooks React Query
 * - Tratamento de erros consistente
 * - Logging estruturado
 * 
 * Alinhado com: types/vagas.types.ts + migration 20260416170000
 * 
 * @version 3.0.0 - Service Completo AAA
 */
import { logger } from '@/shared/utils/logger';
import { sanitizeForILike } from '@/shared/utils/sqlSanitization';
import { supabase } from '@/integrations/supabase';
import { createLocationRepository } from '@/core/location/repositories/createLocationRepository';
import { LocationType } from '@/core/location/types';
import { PublicViewTrackingService } from '@/core/analytics/services/PublicViewTrackingService';
import {
  ProfileSavedEntityService,
} from '@/core/engagement/services/ProfileSavedEntityService';
import { JOB_QUERY_LIMITS } from '../constants/query-limits';
import {
  assertValidVagaWrite,
  mapRowToCandidatura,
  mergeVagaSalaryWrite,
  mapRowToVaga,
  type CandidaturaRowLike,
  type VagaRowLike,
} from './vagas.mapper';
import { sanitizeSalarioTexto, sanitizeSalaryRange } from './vagaSalary';
import { normalizeVagaQueryLimit, normalizeVagaQueryOffset } from './vagaPagination';
import {
  normalizeVagaApplicationChannel,
  normalizeVagaContrato,
  normalizeVagaHighlightType,
  normalizeVagaModalidade,
  normalizeVagaNivel,
  normalizeVagaSalaryMode,
  normalizeVagaStatus,
  normalizeVagaUrgencia,
} from './vagaEnums';
import {
  assertValidExpiresAt,
  assertValidVagaCurriculoUrl,
  assertValidVagaOptionalText,
  assertValidVagasQuantidade,
  sanitizeExpiresAt,
  sanitizeStringList,
  sanitizeVagaContactEmail,
  sanitizeVagaContactPhone,
  sanitizeVagaHttpUrl,
  sanitizeVagaOptionalText,
  sanitizeVagaRequiredText,
  sanitizeVagaSlug,
  VAGA_CATEGORIA_MAX_LENGTH,
  VAGA_DESCRICAO_MAX_LENGTH,
  VAGA_EMPRESA_NOME_MAX_LENGTH,
  VAGA_INSTRUCOES_MAX_LENGTH,
  VAGA_JORNADA_MAX_LENGTH,
  VAGA_MENSAGEM_MAX_LENGTH,
  VAGA_META_DESCRIPTION_MAX_LENGTH,
  VAGA_META_TITLE_MAX_LENGTH,
  VAGA_RESUMO_MAX_LENGTH,
  VAGA_SLUG_MAX_LENGTH,
  VAGA_SUBCATEGORIA_MAX_LENGTH,
  VAGA_TITULO_MAX_LENGTH,
} from './vagaQuantityExpiry';
import type {
  Candidatura,
  Vaga,
  VagaFilters,
  VagaSortOption,
  VagasQueryParams,
  VagasPaginatedResult,
} from '../types/vagas.types';

type QueryError = { code?: string; message?: string } | null;
type QueryResult<T> = Promise<{ data: T; error: QueryError; count?: number | null }>;

interface QueryBuilder<TRow> {
  select(
    columns?: string,
    options?: { count?: "exact" | "planned" | "estimated"; head?: boolean },
  ): QueryBuilder<TRow>;
  insert(values: unknown): QueryBuilder<TRow>;
  update(values: unknown): QueryBuilder<TRow>;
  eq(column: string, value: unknown): QueryBuilder<TRow>;
  neq(column: string, value: unknown): QueryBuilder<TRow>;
  in(column: string, values: readonly unknown[]): QueryBuilder<TRow>;
  or(filters: string): QueryBuilder<TRow>;
  order(
    column: string,
    options?: { ascending?: boolean; nullsFirst?: boolean },
  ): QueryBuilder<TRow>;
  range(from: number, to: number): QueryBuilder<TRow>;
  limit(count: number): QueryBuilder<TRow>;
  textSearch(
    column: string,
    query: string,
    options?: { type?: string; config?: string },
  ): QueryBuilder<TRow>;
  gte(column: string, value: unknown): QueryBuilder<TRow>;
  lte(column: string, value: unknown): QueryBuilder<TRow>;
  contains(column: string, values: readonly unknown[]): QueryBuilder<TRow>;
  single(): QueryResult<TRow>;
  then<
    TResult1 = { data: TRow[]; error: QueryError; count?: number | null },
    TResult2 = never,
  >(
    onfulfilled?:
      | ((
          value: { data: TRow[]; error: QueryError; count?: number | null },
        ) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2>;
}

interface VagasDbClient {
  from<TRow>(table: string): QueryBuilder<TRow>;
}

const vagasDb = supabase as unknown as VagasDbClient;

// ═══════════════════════════════════════════════════════════════════════════════
// MAPEAMENTO DATABASE -> DOMAIN
// ═══════════════════════════════════════════════════════════════════════════════


// ═══════════════════════════════════════════════════════════════════════════════
// SERVICE
// ═══════════════════════════════════════════════════════════════════════════════

export class VagasService {
  private static readonly DEFAULT_LIMIT = JOB_QUERY_LIMITS.DEFAULT_LIMIT;
  private static readonly MAX_LIMIT = JOB_QUERY_LIMITS.MAX_LIMIT;

  /**
   * Leituras públicas dependem do RLS da tabela `vagas` para definir
   * visibilidade/status. Isso evita drift entre o frontend e o enum real
   * do banco quando as migrations locais ainda não foram aplicadas no ambiente.
   */
  private static getPublicQuery(): QueryBuilder<VagaRowLike> {
    return vagasDb.from<VagaRowLike>('vagas');
  }

  private static applyLocationIds<TRow>(
    query: QueryBuilder<TRow>,
    locationIds: string[],
  ): QueryBuilder<TRow> {
    const uniqueLocationIds = Array.from(new Set(locationIds.filter(Boolean)));
    if (uniqueLocationIds.length <= 1) {
      return query.eq('location_id', uniqueLocationIds[0] ?? '');
    }
    return query.in('location_id', uniqueLocationIds);
  }

  /**
   * Listar vagas com filtros territoriais e ordenação
   * Página pública canônica: /vagas/:uf/:cidade
   */
  static async getVagas(params: VagasQueryParams): Promise<VagasPaginatedResult> {
    const { locationId, locationIds, filters, sort = 'newest', limit = this.DEFAULT_LIMIT, offset = 0 } = params;
    // Paginacao (onda 32): limit/offset crus viravam range invalido
    // (NaN/negativo) ou leitura sem o teto declarado MAX_LIMIT; o
    // resultado (page/hasMore) herda os valores julgados.
    const safeLimit = normalizeVagaQueryLimit(limit, this.DEFAULT_LIMIT);
    const safeOffset = normalizeVagaQueryOffset(offset);
    const resolvedLocationIds = locationIds?.length ? locationIds : [locationId];
    
    try {
      let query = this.applyLocationIds(
        this.getPublicQuery().select('*', { count: 'exact' }),
        resolvedLocationIds,
      );

      // Aplicar filtros
      if (filters) {
        // Busca textual
        if (filters.search) {
          query = query.textSearch('search_vector', filters.search, {
            type: 'websearch',
            config: 'portuguese',
          });
        }

        // Categoria
        if (filters.categoria) {
          query = query.eq('categoria', filters.categoria);
        }

        // Subcategoria
        if (filters.subcategoria) {
          query = query.eq('subcategoria', filters.subcategoria);
        }

        // Contrato
        if (filters.contrato) {
          query = query.eq('contrato', String(filters.contrato));
        }

        // Modalidade
        if (filters.modalidade) {
          query = query.eq('modalidade', String(filters.modalidade));
        }

        // Nível
        if (filters.nivel) {
          query = query.eq('nivel', String(filters.nivel));
        }

        // Bairro: filtro visual resolvido para locations.id; query canônica em location_id.
        if (filters.bairroId) {
          query = query.eq('location_id', filters.bairroId);
        }

        // Faixa salarial
        if (filters.salaryMin !== null && filters.salaryMin !== undefined) {
          query = query.gte('salario_min', filters.salaryMin);
        }
        if (filters.salaryMax !== null && filters.salaryMax !== undefined) {
          query = query.lte('salario_max', filters.salaryMax);
        }

        // Apenas com salário definido
        if (filters.hasSalary) {
          query = query.or('salario_min.not.is.null,salary_mode.eq.fixed');
        }

        // Tags
        if (filters.tags && filters.tags.length > 0) {
          query = query.contains('tags', filters.tags);
        }

        // Data de publicação
        if (filters.publishedAfter) {
          query = query.gte('published_at', filters.publishedAfter.toISOString());
        }
      }

      // Ordenação
      switch (sort) {
        case 'relevance':
          // Relevância: ordenação segura por data no banco, ranking de destaque aplicado no cliente.
          query = query.order('published_at', { ascending: false });
          break;
        case 'newest':
          query = query.order('published_at', { ascending: false });
          break;
        case 'salary_desc':
          query = query.order('salario_max', { ascending: false, nullsFirst: true });
          break;
        case 'salary_asc':
          query = query.order('salario_min', { ascending: true, nullsFirst: true });
          break;
        case 'views':
          query = query.order('view_count', { ascending: false });
          break;
        default:
          query = query.order('published_at', { ascending: false });
      }

      // Paginação
      query = query.range(safeOffset, safeOffset + safeLimit - 1);

      const { data, error, count } = await query;

      if (error) {
        logger.error('[VagasService] Erro ao buscar vagas:', error);
        throw new Error(`Falha ao buscar vagas: ${error.message}`);
      }

      const rows = (data ?? []) as VagaRowLike[];
      if (sort === 'relevance') {
        const weight = (highlightType?: string) => {
          switch (highlightType) {
            case 'featured':
              return 3;
            case 'sponsored':
              return 2;
            case 'premium':
              return 1;
            default:
              return 0;
          }
        };
        rows.sort((a, b) => weight(String(b.highlight_type ?? '')) - weight(String(a.highlight_type ?? '')));
      }

      const vagas = rows.map(mapRowToVaga);
      const total = count ?? 0;

      logger.info(`[VagasService] ${vagas.length} vagas encontradas (total: ${total})`);

      return {
        vagas,
        total,
        hasMore: safeOffset + vagas.length < total,
        page: Math.floor(safeOffset / safeLimit) + 1,
      };
    } catch (error) {
      logger.error('[VagasService] Erro inesperado:', error);
      throw error;
    }
  }

  /**
   * Buscar vaga por slug canônico
   * Rota pública: /vagas/:uf/:cidade/:slug
   */
  static async getVagaBySlug(slug: string): Promise<Vaga | null> {
    // Slug fora do contrato (onda 21) nao existe por construcao:
    // nem vai ao banco — maiuscula, espaco, acento e lixo de URL
    // respondem "nao encontrada", nunca uma consulta estranha.
    const normalizedSlug = sanitizeVagaSlug(slug);
    if (!normalizedSlug) return null;
    try {
      const { data, error } = await supabase
        .from('vagas')
        .select('*')
        .eq('slug', normalizedSlug)
        .single();

      if (error) {
        if (error.code === 'PGRST116') {
          return null;
        }
        logger.error(`[VagasService] Erro ao buscar vaga ${slug}:`, error);
        throw new Error(`Falha ao buscar vaga: ${error.message}`);
      }

      // Incrementar view count (fire and forget)
      this.incrementViewCount(data.id).catch(() => {});

      return mapRowToVaga(data as VagaRowLike);
    } catch (error) {
      logger.error('[VagasService] Erro inesperado:', error);
      throw error;
    }
  }

  /**
   * Buscar vaga por ID (para admin/owner)
   */
  static async getVagaById(id: string): Promise<Vaga | null> {
    try {
      const { data, error } = await supabase
        .from('vagas')
        .select('*')
        .eq('id', id)
        .single();

      if (error) {
        if (error.code === 'PGRST116') {
          return null;
        }
        logger.error(`[VagasService] Erro ao buscar vaga ${id}:`, error);
        throw new Error(`Falha ao buscar vaga: ${error.message}`);
      }

      return mapRowToVaga(data as VagaRowLike);
    } catch (error) {
      logger.error('[VagasService] Erro inesperado:', error);
      throw error;
    }
  }

  /**
   * Buscar vagas urgentes em um território
   * NOTA: Requer coluna 'urgencia' com enum ('normal', 'urgente', 'extrema')
   * Migration: 20260417100000_fix_vagas_urgencia_highlight.sql
   */
  static async getVagasUrgentes(locationId: string, limit = 5): Promise<Vaga[]> {
    // Paginacao (onda 32): limit julgado na fronteira (padrao 5).
    const safeLimit = normalizeVagaQueryLimit(limit, 5);
    try {
      const { data, error } = await supabase
        .from('vagas')
        .select('*')
        .eq('location_id', locationId)
        .in('urgencia', ['urgente', 'extrema'])
        .order('published_at', { ascending: false })
        .limit(safeLimit);

      if (error) {
        // Onda 295B: sem fallback legado que rotulava vagas recentes
        // como urgentes/destaque — erro propaga (erro != secao vazia).
        logger.error('[VagasService] Erro ao buscar vagas urgentes:', error);
        throw new Error(`Falha ao buscar vagas urgentes: ${error.message}`);
      }

      return ((data ?? []) as VagaRowLike[]).map(mapRowToVaga);
    } catch (error) {
      logger.error('[VagasService] Erro:', error);
      throw error;
    }
  }

  /**
   * Buscar vagas em destaque/premium
   * NOTA: Requer coluna 'highlight_type' com enum ('none', 'premium', 'sponsored', 'featured')
   * Migration: 20260417100000_fix_vagas_urgencia_highlight.sql
   */
  static async getVagasDestaque(locationId: string, limit = 6): Promise<Vaga[]> {
    // Paginacao (onda 32): limit julgado na fronteira (padrao 6).
    const safeLimit = normalizeVagaQueryLimit(limit, 6);
    try {
      const { data, error } = await supabase
        .from('vagas')
        .select('*')
        .eq('location_id', locationId)
        .neq('highlight_type', 'none')
        .order('highlight_type', { ascending: false })
        .order('published_at', { ascending: false })
        .limit(safeLimit);

      if (error) {
        // Onda 295B: sem fallback legado que rotulava vagas recentes
        // como urgentes/destaque — erro propaga (erro != secao vazia).
        logger.error('[VagasService] Erro ao buscar vagas em destaque:', error);
        throw new Error(`Falha ao buscar vagas em destaque: ${error.message}`);
      }

      return ((data ?? []) as VagaRowLike[]).map(mapRowToVaga);
    } catch (error) {
      logger.error('[VagasService] Erro:', error);
      throw error;
    }
  }

  /**
   * Buscar vagas relacionadas (mesma categoria/tags)
   */
  static async getVagasRelacionadas(vagaId: string, locationId: string, limit = 3): Promise<Vaga[]> {
    // Paginacao (onda 32): limit julgado na fronteira (padrao 3).
    const safeLimit = normalizeVagaQueryLimit(limit, 3);
    try {
      // Primeiro, buscar a vaga para pegar categoria e tags
      const { data: vagaBase, error: errorBase } = await supabase
        .from('vagas')
        .select('categoria, tags')
        .eq('id', vagaId)
        .single();

      if (errorBase) {
        // Vaga base inexistente = relacionadas vazias de verdade;
        // qualquer outro erro e erro, nao vazio (onda 280).
        if (errorBase.code === 'PGRST116') return [];
        logger.error('[VagasService] Erro ao buscar vaga base p/ relacionadas:', errorBase);
        throw new Error(`Falha ao buscar vagas relacionadas: ${errorBase.message}`);
      }
      if (!vagaBase) return [];

      // Sem categoria e sem tags nao ha criterio de semelhanca:
      // vazio honesto, sem montar filtro or() quebrado (tags null
      // derrubava o join e o catch fingia lista vazia).
      // Categoria/tags são texto gravado pelo usuário: crus no .or()
      // injetavam cláusula nova (vírgula/parênteses/chaves). SSOT
      // sanitiza cada termo; sem termo seguro, sem relacionadas.
      const safeCategoria = sanitizeForILike(vagaBase.categoria ?? '');
      const safeTags = (vagaBase.tags ?? [])
        .map((tag: string) => sanitizeForILike(tag).replace(/[{}]/g, ''))
        .filter(Boolean);
      const relatedClauses = [
        ...(safeCategoria ? [`categoria.eq.${safeCategoria}`] : []),
        ...(safeTags.length > 0 ? [`tags.ov.{${safeTags.join(',')}}`] : []),
      ];
      if (relatedClauses.length === 0) return [];

      const { data, error } = await supabase
        .from('vagas')
        .select('*')
        .eq('location_id', locationId)
        .neq('id', vagaId)
        .or(relatedClauses.join(','))
        .order('published_at', { ascending: false })
        .limit(safeLimit);

      if (error) {
        logger.error('[VagasService] Erro ao buscar vagas relacionadas:', error);
        throw new Error(`Falha ao buscar vagas relacionadas: ${error.message}`);
      }

      return (data ?? []).map(mapRowToVaga);
    } catch (error) {
      logger.error('[VagasService] Erro:', error);
      throw error;
    }
  }

  /**
   * Buscar vagas de uma empresa específica
   */
  static async getVagasByEmpresa(
    empresaId: string,
    limit = 10,
    excludeVagaId?: string,
  ): Promise<Vaga[]> {
    // Paginacao (onda 32): limit julgado na fronteira (padrao 10).
    const safeLimit = normalizeVagaQueryLimit(limit, 10);
    try {
      // "Mais vagas desta empresa" (onda 296B): sem excluir a vaga
      // aberta, ela mesma ocupava o topo da lista (clique nela
      // mesma) e roubava uma das vagas exibidas. A exclusao vai na
      // consulta, antes do limit — filtrar depois devolveria menos
      // que o limite pedido.
      let query = vagasDb
        .from<VagaRowLike>('vagas')
        .select('*')
        .eq('empresa_id', empresaId);
      if (excludeVagaId) {
        query = query.neq('id', excludeVagaId);
      }
      const { data, error } = await query
        .order('published_at', { ascending: false })
        .limit(safeLimit);

      if (error) {
        logger.error('[VagasService] Erro ao buscar vagas da empresa:', error);
        throw new Error(`Falha ao buscar vagas da empresa: ${error.message}`);
      }

      return (data ?? []).map(mapRowToVaga);
    } catch (error) {
      logger.error('[VagasService] Erro:', error);
      throw error;
    }
  }

  /**
   * Buscar vagas do usuário atual (para gestão)
   */
  static async getMinhasVagas(profileId: string): Promise<Vaga[]> {
    try {
      const { data, error } = await supabase
        .from('vagas')
        .select('*')
        .eq('owner_profile_id', profileId)
        .order('created_at', { ascending: false });

      if (error) {
        logger.error('[VagasService] Erro ao buscar minhas vagas:', error);
        throw new Error(`Falha ao buscar suas vagas: ${error.message}`);
      }

      return (data ?? []).map(mapRowToVaga);
    } catch (error) {
      logger.error('[VagasService] Erro:', error);
      throw error;
    }
  }

  static async applyToVaga(input: {
    vagaId: string;
    candidatoProfileId: string;
    mensagem?: string;
    curriculoUrl?: string;
  }): Promise<Candidatura> {
    // Curriculo (onda 16): presente precisa ser URL http/https completa
    // — esquema nao-http/sem esquema/credencial nao gravam; a gravacao
    // usa a URL saneada (ausencia honesta = NULL).
    assertValidVagaCurriculoUrl(input.curriculoUrl);
    // Mensagem (onda 18): texto livre sem teto persistia inteiro —
    // presente acima do teto recusa antes de gravar; a gravacao usa o
    // texto saneado (trim + teto; vazio = NULL).
    assertValidVagaOptionalText(input.mensagem, "A mensagem da candidatura", VAGA_MENSAGEM_MAX_LENGTH);
    try {
      const { data, error } = await vagasDb
        .from<CandidaturaRowLike>('vaga_applications')
        .insert({
          vaga_id: input.vagaId,
          candidato_profile_id: input.candidatoProfileId,
          mensagem: sanitizeVagaOptionalText(input.mensagem, VAGA_MENSAGEM_MAX_LENGTH) ?? null,
          curriculo_url: sanitizeVagaHttpUrl(input.curriculoUrl) ?? null,
        })
        .select('*')
        .single();

      if (error) {
        if (error.code === '23505') {
          throw new Error('Voce ja se candidatou a esta vaga.');
        }
        logger.error('[VagasService] Erro ao candidatar-se a vaga:', error);
        throw new Error(`Falha ao enviar candidatura: ${error.message}`);
      }

      return mapRowToCandidatura(data as CandidaturaRowLike);
    } catch (error) {
      logger.error('[VagasService] Erro inesperado ao candidatar-se:', error);
      throw error;
    }
  }

  /**
   * Leitura da propria candidatura interna (onda 284B): fecha o
   * circuito que so gravava — quem voltava a pagina nao via status
   * nenhum e o reclique so colhia o erro de duplicidade. A policy
   * vaga_applications_select ja permite ao candidato ler a propria
   * linha (e ao dono da vaga, as da vaga dele); o filtro duplo
   * vaga+candidato garante que so a propria volta, mesmo pro dono.
   * Erro != vazio: ausencia provada (PGRST116, unique garante <= 1
   * linha) e null; qualquer outra falha lanca pra UI mostrar erro
   * com retry em vez de fingir "voce nao se candidatou".
   */
  static async getMinhaCandidatura(
    vagaId: string,
    candidatoProfileId: string,
  ): Promise<Candidatura | null> {
    if (!vagaId.trim() || !candidatoProfileId.trim()) {
      throw new Error('Falha ao buscar sua candidatura: identificacao ausente.');
    }
    const { data, error } = await vagasDb
      .from<CandidaturaRowLike>('vaga_applications')
      .select('*')
      .eq('vaga_id', vagaId)
      .eq('candidato_profile_id', candidatoProfileId)
      .single();

    if (error) {
      if (error.code === 'PGRST116') return null;
      logger.error('[VagasService] Erro ao buscar minha candidatura:', error);
      throw new Error(`Falha ao buscar sua candidatura: ${error.message}`);
    }
    if (!data) return null;

    // Status desconhecido lanca no mapper (fail-closed): vira erro
    // honesto na UI, nunca um rotulo inventado.
    const candidatura = mapRowToCandidatura(data);
    if (
      candidatura.vagaId !== vagaId ||
      candidatura.candidatoProfileId !== candidatoProfileId
    ) {
      throw new Error('Falha ao buscar sua candidatura: registro divergente.');
    }
    return candidatura;
  }

  static async getSavedVagaIds(): Promise<string[]> {
    return ProfileSavedEntityService.getSavedEntityIds('vaga');
  }

  static async isVagaSaved(vagaId: string): Promise<boolean> {
    return ProfileSavedEntityService.isSaved('vaga', vagaId);
  }

  static async saveVaga(vagaId: string): Promise<void> {
    return ProfileSavedEntityService.save('vaga', vagaId);
  }

  static async removeSavedVaga(vagaId: string): Promise<void> {
    return ProfileSavedEntityService.remove('vaga', vagaId);
  }

  /**
   * Buscar bairros com vagas ativas (para filtros territoriais)
   *
   * Leitura territorial delegada ao owner core/location (SSOT): os
   * bairros sao resolvidos via findByIds (projecao enxuta do
   * repositorio, lotes de 500, erro lanca) em vez de ler `locations`
   * direto. A varredura de `vagas` pagina completa (1000 em 1000,
   * ordem por id) — sem isso, cidade com mais de 1000 vagas truncava
   * no PostgREST e as contagens por bairro saiam subcontadas em
   * silencio. Os locationIds do territorio vao em lotes de 200 para
   * o filtro `in` nao estourar a URL. Erro de leitura lanca (erro !=
   * sem bairros): o chamador (useBairrosComVagas/useQuery) expoe
   * estado de erro com retry em vez de sucesso vazio.
   */
  static async getBairrosComVagas(
    locationId: string,
    locationIds?: string[],
  ): Promise<{ id: string; nome: string; count: number }[]> {
    const resolvedLocationIds = Array.from(
      new Set((locationIds?.length ? locationIds : [locationId]).filter(Boolean)),
    );
    if (resolvedLocationIds.length === 0) return [];

    const counts = new Map<string, number>();
    const pageSize = 1000;
    for (let start = 0; start < resolvedLocationIds.length; start += 200) {
      const chunk = resolvedLocationIds.slice(start, start + 200);
      for (let from = 0; ; from += pageSize) {
        const { data, error } = await this.applyLocationIds(
          vagasDb
            .from<{ id: string; location_id: string | null }>('vagas')
            .select('id, location_id'),
          chunk,
        )
          .order('id', { ascending: true })
          .range(from, from + pageSize - 1);

        if (error) {
          logger.error('[VagasService] Erro ao buscar bairros:', error);
          throw new Error(
            `Falha ao buscar bairros com vagas: ${error.message ?? error.code ?? 'erro desconhecido'}`,
          );
        }

        const page = data ?? [];
        page.forEach((row: { location_id: string | null }) => {
          if (!row.location_id) return;
          counts.set(row.location_id, (counts.get(row.location_id) ?? 0) + 1);
        });
        if (page.length < pageSize) break;
      }
    }

    const countedIds = Array.from(counts.keys());
    if (countedIds.length === 0) return [];

    const repo = createLocationRepository();
    if (!repo.findByIds) {
      throw new Error(
        'Repositorio de locations sem findByIds: nao resolver bairros fora do owner core/location.',
      );
    }
    const locations = await repo.findByIds(countedIds);

    return locations
      .filter((location) => location.type === LocationType.DISTRICT)
      .map((location) => ({
        id: location.id,
        nome: location.name,
        count: counts.get(location.id) ?? 0,
      }))
      .sort(
        (a, b) =>
          b.count - a.count ||
          a.nome.localeCompare(b.nome, 'pt-BR') ||
          a.id.localeCompare(b.id),
      );
  }

  /**
   * Criar nova vaga
   */
  static async createVaga(vagaData: Omit<Vaga, 'id' | 'createdAt' | 'updatedAt' | 'viewCount' | 'applicationCount' | 'shareCount'>): Promise<Vaga> {
    assertValidVagaWrite(vagaData, { completeSalary: true });
    try {
      // Quantidade invalida e expiracao no passado nao gravam: a vaga
      // nasceria morta/invisivel sem erro pra quem publicou (onda 10).
      assertValidVagasQuantidade(vagaData.vagasQuantidade);
      const expiresAt = sanitizeExpiresAt(vagaData.expiresAt);
      assertValidExpiresAt(expiresAt, new Date());
      // Slug (onda 21): grava o saneado pelo contrato unico; slug
      // ausente/invalido nao nasce — a coluna e NOT NULL e o erro
      // cru do banco nao dizia nada a quem publicou.
      const slug = sanitizeVagaSlug(vagaData.slug);
      if (!slug) {
        throw new Error(
          'Slug da vaga e invalido: use apenas letras minusculas, numeros e hifens, sem hifen nas pontas.',
        );
      }
      const dbRow = {
        slug,
        titulo: sanitizeVagaRequiredText(vagaData.titulo, VAGA_TITULO_MAX_LENGTH),
        descricao: sanitizeVagaRequiredText(vagaData.descricao, VAGA_DESCRICAO_MAX_LENGTH),
        resumo: sanitizeVagaOptionalText(vagaData.resumo, VAGA_RESUMO_MAX_LENGTH) ?? null,
        empresa_nome: sanitizeVagaRequiredText(vagaData.empresaNome, VAGA_EMPRESA_NOME_MAX_LENGTH),
        empresa: sanitizeVagaRequiredText(vagaData.empresaNome, VAGA_EMPRESA_NOME_MAX_LENGTH),
        empresa_logo_url: sanitizeVagaHttpUrl(vagaData.empresaLogoUrl) ?? null,
        empresa_id: vagaData.empresaId,
        owner_profile_id: vagaData.ownerProfileId,
        location_id: vagaData.locationId,
        bairro_id: vagaData.bairroId,
        categoria: sanitizeVagaRequiredText(vagaData.categoria, VAGA_CATEGORIA_MAX_LENGTH),
        subcategoria: sanitizeVagaOptionalText(vagaData.subcategoria, VAGA_SUBCATEGORIA_MAX_LENGTH) ?? null,
        // Enums de classificacao (onda 22): grava o canonico do
        // ENUM vigente — a forma de exibicao que o formulario
        // oferece ("Temporário") nao e valor do ENUM e o banco
        // recusava com erro cru. assertValidVagaWrite ja recusou
        // o que nao canoniza; o ?? e defesa, nunca dado novo.
        contrato: normalizeVagaContrato(vagaData.contrato) ?? vagaData.contrato,
        modalidade: normalizeVagaModalidade(vagaData.modalidade) ?? vagaData.modalidade,
        nivel: normalizeVagaNivel(vagaData.nivel) ?? vagaData.nivel,
        // Listas (onda 30): grava a lista saneada pelo contrato
        // unico (trim, sem vazias/duplicadas, item no teto) — ate a
        // onda 29 create/update gravavam crus e a leitura fingia o
        // resto; assertValidVagaWrite ja recusou nao-array, item
        // nao-string e item gigante.
        tags: sanitizeStringList(vagaData.tags),
        // Modo salarial (onda 24): grava o canonico do ENUM
        // vaga_salary_mode vigente — ate a onda 23 o create
        // gravava o valor cru, sem o normalizador unico de
        // vagaEnums que os demais enums ja usavam; o portao
        // (assertValidVagaWrite, completeSalary) ja recusou o
        // que esta fora do conjunto; o ?? e defesa.
        salary_mode: normalizeVagaSalaryMode(vagaData.salaryMode) ?? vagaData.salaryMode,
        salario_min: sanitizeSalaryRange(vagaData.salarioMin, vagaData.salarioMax).salarioMin,
        salario_max: sanitizeSalaryRange(vagaData.salarioMin, vagaData.salarioMax).salarioMax,
        salario_texto: sanitizeSalarioTexto(vagaData.salarioTexto),
        beneficios: sanitizeStringList(vagaData.beneficios),
        requisitos: sanitizeStringList(vagaData.requisitos),
        diferenciais: sanitizeStringList(vagaData.diferenciais),
        responsabilidades: sanitizeStringList(vagaData.responsabilidades),
        jornada_descricao: sanitizeVagaOptionalText(vagaData.jornadaDescricao, VAGA_JORNADA_MAX_LENGTH) ?? null,
        // Enums de ciclo de vida/destaque/canal (onda 23): grava o
        // canonico do ENUM vigente — assertValidVagaWrite ja
        // recusou o que esta fora do conjunto; o ?? e defesa,
        // nunca dado novo.
        application_channel: normalizeVagaApplicationChannel(vagaData.applicationChannel) ?? vagaData.applicationChannel,
        application_url: sanitizeVagaHttpUrl(vagaData.applicationUrl) ?? null,
        application_whatsapp: sanitizeVagaContactPhone(vagaData.applicationWhatsapp) ?? null,
        application_email: sanitizeVagaContactEmail(vagaData.applicationEmail) ?? null,
        application_phone: sanitizeVagaContactPhone(vagaData.applicationPhone) ?? null,
        application_instructions: sanitizeVagaOptionalText(vagaData.applicationInstructions, VAGA_INSTRUCOES_MAX_LENGTH) ?? null,
        status: normalizeVagaStatus(vagaData.status) ?? vagaData.status,
        urgencia: normalizeVagaUrgencia(vagaData.urgencia) ?? vagaData.urgencia,
        highlight_type: normalizeVagaHighlightType(vagaData.highlightType) ?? vagaData.highlightType,
        vagas_quantidade: vagaData.vagasQuantidade,
        expires_at: expiresAt?.toISOString(),
        meta_title: sanitizeVagaOptionalText(vagaData.metaTitle, VAGA_META_TITLE_MAX_LENGTH) ?? null,
        meta_description: sanitizeVagaOptionalText(vagaData.metaDescription, VAGA_META_DESCRIPTION_MAX_LENGTH) ?? null,
        og_image_url: sanitizeVagaHttpUrl(vagaData.ogImageUrl) ?? null,
      };

      const { data, error } = await supabase
        .from('vagas')
        .insert(dbRow as never)
        .select()
        .single();

      if (error) {
        logger.error('[VagasService] Erro ao criar vaga:', error);
        throw new Error(`Falha ao criar vaga: ${error.message}`);
      }

      logger.info(`[VagasService] Vaga criada: ${data.id}`);
      return mapRowToVaga(data as VagaRowLike);
    } catch (error) {
      logger.error('[VagasService] Erro:', error);
      throw error;
    }
  }

  /**
   * Atualizar vaga existente
   */
  static async updateVaga(id: string, updates: Partial<Vaga>): Promise<Vaga> {
    assertValidVagaWrite(updates);
    try {
      const dbRow: Record<string, unknown> = {};
      // Salário parcial julga contra o gravado: sem fundir, min novo
      // maior que o max persistido (ou modo sem salário) gravava sujo.
      if (
        updates.salaryMode !== undefined ||
        updates.salarioMin !== undefined ||
        updates.salarioMax !== undefined
      ) {
        const { data: current, error: currentError } = await supabase
          .from('vagas')
          .select('salary_mode, salario_min, salario_max')
          .eq('id', id)
          .single();
        if (currentError || !current) {
          throw new Error(
            `Falha ao conferir salario atual da vaga: ${currentError?.message ?? 'vaga nao encontrada'}`,
          );
        }
        const effective = mergeVagaSalaryWrite(
          current as Record<string, unknown>,
          updates,
        );
        updates = {
          ...updates,
          salaryMode: effective.salaryMode ?? undefined,
          salarioMin: effective.salarioMin ?? undefined,
          salarioMax: effective.salarioMax ?? undefined,
        };
        // Limpeza explícita: undefined não mapeia para o dbRow abaixo.
        if (effective.salarioMin === null) dbRow.salario_min = null;
        if (effective.salarioMax === null) dbRow.salario_max = null;
      }
      
      // Mapear apenas campos permitidos
      if (updates.titulo !== undefined) dbRow.titulo = sanitizeVagaRequiredText(updates.titulo, VAGA_TITULO_MAX_LENGTH);
      if (updates.descricao !== undefined) dbRow.descricao = sanitizeVagaRequiredText(updates.descricao, VAGA_DESCRICAO_MAX_LENGTH);
      if (updates.resumo !== undefined) dbRow.resumo = sanitizeVagaOptionalText(updates.resumo, VAGA_RESUMO_MAX_LENGTH) ?? null;
      if (updates.empresaNome !== undefined) dbRow.empresa_nome = sanitizeVagaRequiredText(updates.empresaNome, VAGA_EMPRESA_NOME_MAX_LENGTH);
      if (updates.empresaLogoUrl !== undefined) dbRow.empresa_logo_url = sanitizeVagaHttpUrl(updates.empresaLogoUrl) ?? null;
      if (updates.bairroId !== undefined) dbRow.bairro_id = updates.bairroId;
      if (updates.categoria !== undefined) dbRow.categoria = sanitizeVagaRequiredText(updates.categoria, VAGA_CATEGORIA_MAX_LENGTH);
      if (updates.subcategoria !== undefined) dbRow.subcategoria = sanitizeVagaOptionalText(updates.subcategoria, VAGA_SUBCATEGORIA_MAX_LENGTH) ?? null;
      // Enums de classificacao (onda 22): idem create — grava o
      // canonico; assertValidVagaWrite(updates) ja recusou o que
      // nao canoniza.
      if (updates.contrato !== undefined) dbRow.contrato = normalizeVagaContrato(updates.contrato) ?? updates.contrato;
      if (updates.modalidade !== undefined) dbRow.modalidade = normalizeVagaModalidade(updates.modalidade) ?? updates.modalidade;
      if (updates.nivel !== undefined) dbRow.nivel = normalizeVagaNivel(updates.nivel) ?? updates.nivel;
      // Listas (onda 30): idem create — grava a lista saneada;
      // assertValidVagaWrite(updates) ja recusou o presente sujo.
      if (updates.tags !== undefined) dbRow.tags = sanitizeStringList(updates.tags);
      // Modo salarial (onda 24): idem create — grava o canonico
      // de vagaEnums; quando o update toca salario, updates ja
      // traz o modo efetivo fundido por mergeVagaSalaryWrite.
      if (updates.salaryMode !== undefined) dbRow.salary_mode = normalizeVagaSalaryMode(updates.salaryMode) ?? updates.salaryMode;
      if (updates.salarioMin !== undefined || updates.salarioMax !== undefined) {
        // Faixa e saneada como par: max < min nunca grava intervalo invertido.
        const range = sanitizeSalaryRange(updates.salarioMin, updates.salarioMax);
        if (updates.salarioMin !== undefined) dbRow.salario_min = range.salarioMin ?? null;
        if (updates.salarioMax !== undefined) dbRow.salario_max = range.salarioMax ?? null;
      }
      if (updates.salarioTexto !== undefined) dbRow.salario_texto = sanitizeSalarioTexto(updates.salarioTexto) ?? null;
      if (updates.beneficios !== undefined) dbRow.beneficios = sanitizeStringList(updates.beneficios);
      if (updates.requisitos !== undefined) dbRow.requisitos = sanitizeStringList(updates.requisitos);
      if (updates.diferenciais !== undefined) dbRow.diferenciais = sanitizeStringList(updates.diferenciais);
      if (updates.responsabilidades !== undefined) dbRow.responsabilidades = sanitizeStringList(updates.responsabilidades);
      if (updates.jornadaDescricao !== undefined) dbRow.jornada_descricao = sanitizeVagaOptionalText(updates.jornadaDescricao, VAGA_JORNADA_MAX_LENGTH) ?? null;
      // Enums de ciclo de vida/destaque/canal (onda 23): idem
      // create — grava o canonico; assertValidVagaWrite(updates)
      // ja recusou o que esta fora do conjunto do ENUM.
      if (updates.applicationChannel !== undefined) dbRow.application_channel = normalizeVagaApplicationChannel(updates.applicationChannel) ?? updates.applicationChannel;
      if (updates.applicationUrl !== undefined) dbRow.application_url = sanitizeVagaHttpUrl(updates.applicationUrl) ?? null;
      if (updates.applicationWhatsapp !== undefined) dbRow.application_whatsapp = sanitizeVagaContactPhone(updates.applicationWhatsapp) ?? null;
      if (updates.applicationEmail !== undefined) dbRow.application_email = sanitizeVagaContactEmail(updates.applicationEmail) ?? null;
      if (updates.applicationPhone !== undefined) dbRow.application_phone = sanitizeVagaContactPhone(updates.applicationPhone) ?? null;
      if (updates.applicationInstructions !== undefined) dbRow.application_instructions = sanitizeVagaOptionalText(updates.applicationInstructions, VAGA_INSTRUCOES_MAX_LENGTH) ?? null;
      if (updates.status !== undefined) dbRow.status = normalizeVagaStatus(updates.status) ?? updates.status;
      if (updates.urgencia !== undefined) dbRow.urgencia = normalizeVagaUrgencia(updates.urgencia) ?? updates.urgencia;
      if (updates.highlightType !== undefined) dbRow.highlight_type = normalizeVagaHighlightType(updates.highlightType) ?? updates.highlightType;
      if (updates.vagasQuantidade !== undefined) {
        assertValidVagasQuantidade(updates.vagasQuantidade);
        dbRow.vagas_quantidade = updates.vagasQuantidade;
      }
      if (updates.expiresAt !== undefined) {
        // Invalid Date explicito vira limpeza da expiracao (null), nunca
        // lixo gravado; data valida no passado e recusada (onda 10).
        const expiresAt = sanitizeExpiresAt(updates.expiresAt);
        assertValidExpiresAt(expiresAt, new Date());
        dbRow.expires_at = expiresAt?.toISOString() ?? null;
      }
      if (updates.metaTitle !== undefined) dbRow.meta_title = sanitizeVagaOptionalText(updates.metaTitle, VAGA_META_TITLE_MAX_LENGTH) ?? null;
      if (updates.metaDescription !== undefined) dbRow.meta_description = sanitizeVagaOptionalText(updates.metaDescription, VAGA_META_DESCRIPTION_MAX_LENGTH) ?? null;
      if (updates.ogImageUrl !== undefined) dbRow.og_image_url = sanitizeVagaHttpUrl(updates.ogImageUrl) ?? null;

      const { data, error } = await supabase
        .from('vagas')
        .update(dbRow)
        .eq('id', id)
        .select()
        .single();

      if (error) {
        logger.error(`[VagasService] Erro ao atualizar vaga ${id}:`, error);
        throw new Error(`Falha ao atualizar vaga: ${error.message}`);
      }

      logger.info(`[VagasService] Vaga atualizada: ${id}`);
      return mapRowToVaga(data as VagaRowLike);
    } catch (error) {
      logger.error('[VagasService] Erro:', error);
      throw error;
    }
  }

  /**
   * Publicar vaga (mudar status de draft para published)
   */
  static async publishVaga(id: string): Promise<Vaga> {
    return this.updateVaga(id, { status: 'published' });
  }

  /**
   * Pausar vaga
   */
  static async pauseVaga(id: string): Promise<Vaga> {
    return this.updateVaga(id, { status: 'paused' });
  }

  /**
   * Encerrar vaga
   */
  static async closeVaga(id: string): Promise<Vaga> {
    return this.updateVaga(id, { status: 'closed' });
  }

  /**
   * Excluir vaga (apenas se estiver em rascunho ou pending_review)
   */
  static async deleteVaga(id: string): Promise<void> {
    try {
      const { data, error } = await supabase
        .from('vagas')
        .delete()
        .eq('id', id)
        .select('id');

      if (!error && !data?.length) throw new Error('Vaga não encontrada ou sem permissão.');
      if (error) {
        logger.error(`[VagasService] Erro ao excluir vaga ${id}:`, error);
        throw new Error(`Falha ao excluir vaga: ${error.message}`);
      }

      logger.info(`[VagasService] Vaga excluída: ${id}`);
    } catch (error) {
      logger.error('[VagasService] Erro:', error);
      throw error;
    }
  }

  /**
   * Incrementar contador de visualizações
   */
  private static async incrementViewCount(id: string): Promise<void> {
    try {
      await PublicViewTrackingService.track('vaga', id);
    } catch {
      // Silencioso - não quebrar a experiência por analytics
    }
  }

  /**
   * Gerar slug único para nova vaga
   */
  static generateSlug(titulo: string, empresa: string): string {
    const timestamp = Date.now().toString(36);
    // Contrato da onda 21: a saida precisa caber no teto do slug
    // (VAGA_SLUG_MAX_LENGTH) — a base corta preservando o sufixo de
    // unicidade, e titulo/empresa so de simbolos nao geram slug com
    // hifen na ponta (o timestamp sozinho ja e slug valido).
    const base = `${titulo}-${empresa}`
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, VAGA_SLUG_MAX_LENGTH - timestamp.length - 1)
      .replace(/-+$/g, '');
    return base ? `${base}-${timestamp}` : timestamp;
  }
}

// Export singleton
export const vagasService = VagasService;

