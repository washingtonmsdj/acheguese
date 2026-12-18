/**
 * TerritorialHighlightService
 *
 * Camada de serviço para destaques editoriais territoriais.
 * Centraliza regras de negócio — componentes não decidem nada.
 *
 * Regras:
 *   - Apenas destaques ativos e dentro da validade são retornados por padrão
 *   - Ordenação por position ASC
 *   - Suporta bairro (location) e grupo (group)
 *   - Erro de leitura propaga — erro nunca vira lista vazia afirmada
 *   - starts_at deve ser anterior a ends_at quando ambos presentes
 */

import { createTerritorialHighlightRepository } from './createTerritorialHighlightRepository';
import {
  isProvenId,
  proveHighlightDates,
  proveHighlightQuery,
  proveHighlightStatus,
  proveHighlightType,
} from './highlightProof';
import type {
  TerritorialHighlight,
  CreateHighlightInput,
  HighlightQuery,
  HighlightStatus,
} from './types';
import type { ResolvedTerritory } from '@/core/routing/hooks/useResolveTerritoryFromUrl';

export class TerritorialHighlightService {
  private repo = createTerritorialHighlightRepository();

  // ── Leitura ────────────────────────────────────────────────────────────────

  /** Lista destaques válidos para um território resolvido (uso na landing). */
  async getHighlightsForResolved(
    resolved: ResolvedTerritory,
  ): Promise<TerritorialHighlight[]> {
    if (!resolved) return [];
    const query: HighlightQuery =
      resolved.kind === 'group'
        ? { territory_type: 'group',    territory_ref_id: resolved.group?.id }
        : resolved.kind === 'location'
          ? { territory_type: 'location', territory_ref_id: resolved.location?.id }
          : (() => { throw new Error('Território do destaque não provado'); })();
    proveHighlightQuery(query);
    return this.repo.listForTerritory(query);
  }

  /**
   * Lista TODOS os destaques de um território (uso no admin — inclui
   * inativos/expirados). Erro propaga: [] só com leitura confirmada vazia.
   */
  async listAllForTerritory(query: HighlightQuery): Promise<TerritorialHighlight[]> {
    proveHighlightQuery(query);
    return this.repo.listForTerritory({ ...query, only_valid: false });
  }

  async findById(id: string): Promise<TerritorialHighlight | null> {
    if (!isProvenId(id)) throw new Error('Destaque territorial não provado');
    return this.repo.findById(id);
  }

  // ── Escrita ────────────────────────────────────────────────────────────────

  /** Cria um novo destaque com validação de negócio. */
  async createHighlight(input: CreateHighlightInput): Promise<TerritorialHighlight> {
    this.validateInput(input);
    return this.repo.create(input);
  }

  /** Atualiza campos de um destaque existente. */
  async updateHighlight(
    id: string,
    input: Partial<CreateHighlightInput>,
  ): Promise<TerritorialHighlight> {
    if (!isProvenId(id)) throw new Error('Destaque territorial não provado');
    if (input.highlight_type !== undefined) proveHighlightType(input.highlight_type);
    if (input.status !== undefined) proveHighlightStatus(input.status);
    if (input.starts_at !== undefined || input.ends_at !== undefined) {
      const existing = await this.repo.findById(id);
      if (!existing) throw new Error('Destaque territorial não encontrado');
      const starts = input.starts_at ?? existing.starts_at;
      const ends   = input.ends_at   ?? existing.ends_at;
      this.validateDates(starts, ends);
    }
    return this.repo.update(id, input);
  }

  /** Ativa ou desativa um destaque. */
  async setHighlightStatus(id: string, status: HighlightStatus): Promise<TerritorialHighlight> {
    if (!isProvenId(id)) throw new Error('Destaque territorial não provado');
    return this.repo.update(id, { status: proveHighlightStatus(status) });
  }

  /** Remove permanentemente um destaque. */
  async deleteHighlight(id: string): Promise<void> {
    if (!isProvenId(id)) throw new Error('Destaque territorial não provado');
    return this.repo.delete(id);
  }

  /**
   * Reordena destaques de um território.
   * Recebe array de { id, position } e aplica em batch.
   * IDs/posições duplicados ou sem prova reprovam antes de qualquer escrita.
   */
  async reorderHighlights(
    items: Array<{ id: string; position: number }>,
  ): Promise<void> {
    if (
      !Array.isArray(items) ||
      items.some(
        (item) =>
          !isProvenId(item?.id) ||
          !Number.isInteger(item?.position) ||
          item.position < 0,
      ) ||
      new Set(items.map((item) => item.id)).size !== items.length ||
      new Set(items.map((item) => item.position)).size !== items.length
    ) {
      throw new Error('Reordenação de destaques não provada');
    }
    await Promise.all(
      items.map(({ id, position }) => this.repo.update(id, { position })),
    );
  }

  // ── Validação interna ──────────────────────────────────────────────────────

  private validateInput(input: CreateHighlightInput): void {
    if (!input.title?.trim()) throw new Error('Título é obrigatório');
    proveHighlightQuery({
      territory_type: input.territory_type,
      territory_ref_id: input.territory_ref_id,
    });
    proveHighlightType(input.highlight_type);
    if (input.status !== undefined) proveHighlightStatus(input.status);
    if (
      input.position !== undefined &&
      (!Number.isInteger(input.position) || input.position < 0)
    ) {
      throw new Error('Posição do destaque não provada');
    }
    this.validateDates(input.starts_at, input.ends_at);
    // CTA: se um dos dois existe, o outro deve existir
    if ((input.cta_label && !input.cta_url) || (!input.cta_label && input.cta_url)) {
      throw new Error('CTA requer label e URL juntos');
    }
  }

  private validateDates(starts?: string | null, ends?: string | null): void {
    proveHighlightDates(starts, ends);
  }
}

export const territorialHighlightService = new TerritorialHighlightService();
