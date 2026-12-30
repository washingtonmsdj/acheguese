/**
 * HierarchyView
 *
 * Visualização hierárquica completa de territórios (árvore).
 * Exibe estados → cidades → bairros + grupos territoriais.
 *
 * SSOT: Props tipadas vindas de sections/types.ts; estado vazio/busca/
 * órfãos derivado em HierarchyView.model (busca sem resultado ≠ vazio,
 * grupo sem âncora nesta leitura é avisado, nunca some em silêncio).
 */

import { AlertTriangle, MapPin, SearchX } from 'lucide-react';
import { TerritoryTreeNode } from '../tree';
import type { HierarchyViewProps } from '../../sections/types';
import { deriveHierarchyViewState } from './HierarchyView.model';

const VISIBLE_ORPHAN_NAMES = 5;

export function HierarchyView({
  tree,
  groups,
  groupMembers,
  allLocations,
  searchQuery,
  isToggling,
  onToggleLocation,
  onToggleGroup,
  onEditGroup,
  onToggleLocationFlag,
  onToggleGroupFlag,
}: HierarchyViewProps) {
  const state = deriveHierarchyViewState({ tree, groups, allLocations, searchQuery });
  const orphanNames = state.orphanGroups.slice(0, VISIBLE_ORPHAN_NAMES).map(g => g.name);
  const orphanExtra = state.orphanGroups.length - orphanNames.length;

  return (
    <>
      {state.orphanGroups.length > 0 && (
        <div
          role="alert"
          className="mb-3 flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-foreground"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            {state.orphanGroups.length}{' '}
            {state.orphanGroups.length === 1 ? 'grupo territorial' : 'grupos territoriais'}{' '}
            sem cidade-âncora nesta leitura{' '}
            {state.orphanGroups.length === 1 ? 'não aparece' : 'não aparecem'} na árvore:{' '}
            {orphanNames.join(', ')}
            {orphanExtra > 0 ? ` e mais ${orphanExtra}` : ''}. Veja na visualização de
            grupos ou ajuste o filtro.
          </p>
        </div>
      )}

      {/* Legenda das colunas: só com nó visível na árvore */}
      {state.hasVisibleTreeMatch && (
        <div className="flex items-center justify-end gap-4 px-4 py-2 text-[10px] text-muted-foreground border-b border-border mb-2">
          <span className="font-medium">Seletor</span>
          <span className="hidden sm:inline font-medium">Landing</span>
          <span className="hidden sm:inline font-medium">URL</span>
        </div>
      )}

      {/* Árvore hierárquica */}
      <div className="space-y-1">
        {tree.map(node => (
          <TerritoryTreeNode
            key={node.id}
            node={node}
            groups={groups}
            groupMembers={groupMembers}
            allLocations={allLocations}
            depth={0}
            searchQuery={searchQuery}
            onToggleLocation={onToggleLocation}
            onToggleGroup={onToggleGroup}
            onEditGroup={onEditGroup}
            onToggleLocationFlag={onToggleLocationFlag}
            onToggleGroupFlag={onToggleGroupFlag}
            isToggling={isToggling}
          />
        ))}

        {state.kind === 'empty' && (
          <div className="text-center py-16">
            <MapPin className="h-12 w-12 text-muted-foreground mx-auto mb-3 opacity-30" />
            <p className="text-sm text-muted-foreground font-medium">
              Nenhuma localização encontrada
            </p>
          </div>
        )}

        {state.kind === 'search-empty' && (
          <div className="text-center py-16">
            <SearchX className="h-12 w-12 text-muted-foreground mx-auto mb-3 opacity-30" />
            <p className="text-sm text-muted-foreground font-medium">
              Nenhum território encontrado para &ldquo;{searchQuery.trim()}&rdquo;
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              Limpe a busca para ver a árvore completa.
            </p>
          </div>
        )}

        {state.kind === 'ready' && tree.length === 0 && (
          <div className="text-center py-16">
            <MapPin className="h-12 w-12 text-muted-foreground mx-auto mb-3 opacity-30" />
            <p className="text-sm text-muted-foreground font-medium">
              Nenhuma localização nesta árvore
            </p>
          </div>
        )}
      </div>
    </>
  );
}
