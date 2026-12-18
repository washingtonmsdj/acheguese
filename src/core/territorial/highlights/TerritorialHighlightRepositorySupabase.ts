/**
 * TerritorialHighlightRepositorySupabase
 *
 * Public reads stay on the Data API with the reviewed projection/RLS boundary.
 * Complete admin reads and every mutation go through admin-highlights-rpc.
 *
 * Fail-closed: erro de leitura propaga (nunca vira lista vazia), território
 * sem prova não consulta (ref vazio listava todos os territórios), linha de
 * outro território/inativa/expirada/duplicada reprova a leitura e a lista
 * pública pagina até o total provado (sem truncamento silencioso).
 */
import { supabase } from '@/integrations/supabase';
import {
  invokeNullableSupabaseBroker,
  invokeSupabaseBroker,
} from '@/core/infrastructure/edge-functions/edgeFunctionBroker';
import type { ITerritorialHighlightRepository } from './ITerritorialHighlightRepository';
import {
  isProvenId,
  proveHighlight,
  proveHighlightList,
  proveHighlightQuery,
} from './highlightProof';
import type {
  TerritorialHighlight,
  CreateHighlightInput,
  HighlightQuery,
} from './types';

const ADMIN_HIGHLIGHTS_FUNCTION = 'admin-highlights-rpc';
const SERVICE_NAME = 'TerritorialHighlightRepositorySupabase';
const PAGE_SIZE = 500;
const PUBLIC_HIGHLIGHT_COLUMNS = [
  'id',
  'territory_type',
  'territory_ref_id',
  'highlight_type',
  'entity_id',
  'title',
  'subtitle',
  'image_url',
  'cta_label',
  'cta_url',
  'position',
  'status',
  'starts_at',
  'ends_at',
  'created_at',
  'updated_at',
].join(',');

export class TerritorialHighlightRepositorySupabase
  implements ITerritorialHighlightRepository
{
  async listForTerritory(query: HighlightQuery): Promise<TerritorialHighlight[]> {
    proveHighlightQuery(query);
    const onlyValid = query.only_valid !== false;

    if (!onlyValid) {
      // Leitura administrativa completa: erro propaga e payload é provado.
      // Devolver [] afirmaria "nenhum destaque" sem ter lido nada.
      const result = await invokeSupabaseBroker<unknown, 'listAll'>({
        action: 'listAll',
        functionName: ADMIN_HIGHLIGHTS_FUNCTION,
        params: {
          territory_type: query.territory_type,
          territory_ref_id: query.territory_ref_id,
        },
        serviceName: SERVICE_NAME,
      });
      return proveHighlightList(result, query);
    }

    const now = new Date();
    const rows: unknown[] = [];
    let total: number | null = null;
    for (let from = 0; total === null || rows.length < total; from += PAGE_SIZE) {
      const { data, error, count } = await supabase
        .from('territorial_highlights')
        .select(PUBLIC_HIGHLIGHT_COLUMNS, { count: 'exact' })
        .eq('territory_type', query.territory_type)
        .eq('territory_ref_id', query.territory_ref_id)
        .eq('status', 'active')
        .or(`starts_at.is.null,starts_at.lte.${now.toISOString()}`)
        .or(`ends_at.is.null,ends_at.gt.${now.toISOString()}`)
        .order('position', { ascending: true })
        .order('starts_at', { ascending: false })
        .range(from, from + PAGE_SIZE - 1);

      if (error) {
        throw new Error(
          `Não foi possível carregar os destaques territoriais: ${error.message}`,
        );
      }
      if (
        !Array.isArray(data) ||
        typeof count !== 'number' ||
        !Number.isInteger(count) ||
        count < 0 ||
        (total !== null && count !== total) ||
        data.length > PAGE_SIZE ||
        rows.length + data.length > count ||
        (data.length === 0 && rows.length < count)
      ) {
        throw new Error('Lista de destaques territoriais não provada');
      }
      total = count;
      rows.push(...data);
    }
    return proveHighlightList(rows, query, now.getTime());
  }

  async findById(id: string): Promise<TerritorialHighlight | null> {
    if (!isProvenId(id)) throw new Error('Destaque territorial não provado');
    const result = await invokeNullableSupabaseBroker<unknown, 'getById'>({
      action: 'getById',
      functionName: ADMIN_HIGHLIGHTS_FUNCTION,
      params: { id },
      serviceName: SERVICE_NAME,
    });
    if (result === null) return null;
    const highlight = proveHighlight(result);
    if (highlight.id !== id) throw new Error('Destaque territorial não provado');
    return highlight;
  }

  async create(input: CreateHighlightInput): Promise<TerritorialHighlight> {
    const result = await invokeSupabaseBroker<unknown, 'create'>({
      action: 'create',
      functionName: ADMIN_HIGHLIGHTS_FUNCTION,
      params: input,
      serviceName: SERVICE_NAME,
    });
    return proveHighlight(result, {
      territory_type: input.territory_type,
      territory_ref_id: input.territory_ref_id,
    });
  }

  async update(
    id: string,
    input: Partial<CreateHighlightInput>,
  ): Promise<TerritorialHighlight> {
    if (!isProvenId(id)) throw new Error('Destaque territorial não provado');
    const result = await invokeSupabaseBroker<unknown, 'update'>({
      action: 'update',
      functionName: ADMIN_HIGHLIGHTS_FUNCTION,
      params: { id, ...input },
      serviceName: SERVICE_NAME,
    });
    const highlight = proveHighlight(result);
    if (highlight.id !== id) throw new Error('Destaque territorial não provado');
    return highlight;
  }

  async delete(id: string): Promise<void> {
    if (!isProvenId(id)) throw new Error('Destaque territorial não provado');
    const result = await invokeSupabaseBroker<{ removed: boolean }, 'delete'>({
      action: 'delete',
      functionName: ADMIN_HIGHLIGHTS_FUNCTION,
      params: { id },
      serviceName: SERVICE_NAME,
    });
    if (result?.removed !== true) {
      throw new Error('Remoção do destaque territorial não provada');
    }
  }
}
