/**
 * AdminTerritoryViewSection
 * 
 * Seção principal de visualização que alterna entre 3 modos:
 * - Hierárquica (árvore completa)
 * - Grupos (apenas grupos territoriais)
 * - Localizações (apenas localizações sem grupos)
 * 
 * SSOT: Props tipadas vindas de types.ts
 * Sem gambiarras: Componente focado apenas em orquestração de views
 */
import { logger } from '@/shared/utils/logger';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/shared/components/ui/button';
import { HierarchyView, GroupsView, LocationsView } from '../components/views';
import { buildTree, type TerritoryTree } from '../utils/treeUtils';
import type { AdminTerritoryViewSectionProps } from './types';
export function AdminTerritoryViewSection({
  filterState,
  searchQuery,
  locations,
  groups,
  groupMembers,
  isToggling,
  onToggleLocation,
  onToggleGroup,
  onToggleLocationFlag,
  onToggleGroupFlag,
  onEditGroup,
}: AdminTerritoryViewSectionProps) {
  // Filtrar localizações e grupos baseado no filtro ativo
  const { filteredLocations, filteredGroups } = useMemo(() => {
    let workingLocations = locations;
    let workingGroups = groups;

    // Se não há filtro ativo, aplicar filtro de tipo
    if (filterState.active === null) {
      if (filterState.type === 'locations') {
        workingGroups = []; // Esconder grupos
      } else if (filterState.type === 'groups') {
        // Manter apenas localizações que são pais de grupos
        const neededLocationIds = new Set<string>();
        const locationMap = new Map(locations.map(l => [l.id, l]));
        
        groups.forEach(grp => {
          if (grp.parent_id) {
            neededLocationIds.add(grp.parent_id);
            let currentId = grp.parent_id;
            while (currentId) {
              const parent = locationMap.get(currentId);
              if (parent?.parent_id) {
                neededLocationIds.add(parent.parent_id);
                currentId = parent.parent_id;
              } else {
                break;
              }
            }
          }
        });
        
        workingLocations = locations.filter(loc => neededLocationIds.has(loc.id));
      }
      
      return { filteredLocations: workingLocations, filteredGroups: workingGroups };
    }

    // Encontrar localizações e grupos que correspondem ao filtro de ativo/inativo
    const matchingLocations = workingLocations.filter(loc => loc.is_selector_active === filterState.active);
    const matchingGroups = workingGroups.filter(grp => grp.is_selector_active === filterState.active);

    // Se estiver filtrando por ativos, incluir todos os pais necessários
    if (filterState.active === true) {
      const neededIds = new Set<string>();
      const locationMap = new Map(locations.map(l => [l.id, l]));
      
      // Adicionar as localizações ativas
      matchingLocations.forEach(loc => {
        neededIds.add(loc.id);
        // Adicionar todos os pais usando o mapa completo
        let currentId = loc.parent_id;
        while (currentId) {
          neededIds.add(currentId);
          const parent = locationMap.get(currentId);
          currentId = parent?.parent_id || null;
        }
      });

      // Adicionar pais dos grupos ativos (anchor_city e seus pais)
      matchingGroups.forEach(grp => {
        if (grp.parent_id) {
          neededIds.add(grp.parent_id);
          let currentId = grp.parent_id;
          while (currentId) {
            const parent = locationMap.get(currentId);
            if (parent?.parent_id) {
              neededIds.add(parent.parent_id);
              currentId = parent.parent_id;
            } else {
              break;
            }
          }
        }
      });

      return {
        filteredLocations: locations.filter(loc => neededIds.has(loc.id)),
        filteredGroups: matchingGroups,
      };
    }

    // Para filtro de inativos, mostrar apenas os inativos sem hierarquia
    return {
      filteredLocations: matchingLocations,
      filteredGroups: matchingGroups,
    };
  }, [locations, groups, filterState]);

  // Erro de leitura ≠ território vazio: falha ao montar a árvore mantém a
  // última leitura provada (rotulada, sem mutação) e oferece recarregar.
  const attempt = useMemo((): { tree: TerritoryTree | null; error: Error | null } => {
    try {
      return { tree: buildTree(filteredLocations), error: null };
    } catch (err) {
      logger.error('Error building tree:', err);
      return { tree: null, error: err instanceof Error ? err : new Error(String(err)) };
    }
  }, [filteredLocations]);

  // Busca nas views planas (grupos/localizações): a hierárquica já filtra na
  // árvore; sem isto a busca era ignorada nesses modos e a lista/contagem
  // mostravam tudo como se fosse o resultado. Mesma semântica da árvore
  // (nome/slug), mais o contexto que a view exibe: bairro membro e
  // cidade-âncora no grupo, localização-mãe na localização.
  const { visibleGroups, visibleLocations } = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) {
      return { visibleGroups: filteredGroups, visibleLocations: filteredLocations };
    }
    const locationById = new Map(locations.map(loc => [loc.id, loc]));
    const matchesNode = (name: string, slug: string) =>
      name.toLowerCase().includes(query) || slug.toLowerCase().includes(query);
    const matchesRelated = (id: string | null | undefined) => {
      const related = id ? locationById.get(id) : undefined;
      return related ? matchesNode(related.name, related.slug) : false;
    };
    return {
      visibleGroups: filteredGroups.filter(group =>
        matchesNode(group.name, group.slug) ||
        matchesRelated(group.parent_id) ||
        (group.member_ids ?? []).some(memberId => matchesRelated(memberId)),
      ),
      visibleLocations: filteredLocations.filter(loc =>
        matchesNode(loc.name, loc.slug) || matchesRelated(loc.parent_id),
      ),
    };
  }, [filteredGroups, filteredLocations, locations, searchQuery]);

  const isFlatView = filterState.active === null && filterState.type !== 'all';
  const [lastProvenTree, setLastProvenTree] = useState<TerritoryTree | null>(null);
  useEffect(() => {
    if (attempt.tree) setLastProvenTree(attempt.tree);
  }, [attempt]);

  const shownTree = attempt.tree ?? lastProvenTree;
  const isStaleTree = attempt.error !== null && lastProvenTree !== null;
  const isHierarchy = !(filterState.active === null && (filterState.type === 'groups' || filterState.type === 'locations'));

  const hasActiveFilters = filterState.active !== null || filterState.type !== 'all';

  return (
    <div className="bg-card border rounded-xl p-5 shadow-sm">
      {/* Banner de filtro ativo */}
      {hasActiveFilters && (
        <div className="mb-4 p-3 bg-primary/5 border border-primary/20 rounded-lg">
          <p className="text-sm text-muted-foreground">
            {filterState.active === true && 'Mostrando apenas territórios visíveis no seletor'}
            {filterState.active === false && 'Mostrando apenas territórios ocultos do seletor'}
            {filterState.type === 'locations' && filterState.active === null && 'Mostrando apenas localizações (sem grupos)'}
            {filterState.type === 'groups' && filterState.active === null && 'Mostrando apenas grupos territoriais'}
            {isFlatView && searchQuery.trim() && ` · busca “${searchQuery.trim()}”`}
            {' '}({isFlatView ? visibleLocations.length : filteredLocations.length} localizações + {isFlatView ? visibleGroups.length : filteredGroups.length} grupos)
          </p>
        </div>
      )}
      
      {isHierarchy && attempt.error && (
        <div role="alert" className="mb-4 p-3 bg-destructive/5 border border-destructive/30 rounded-lg">
          <p className="text-sm font-medium text-destructive">
            Erro ao montar a árvore de territórios — a leitura atual não é confiável.
          </p>
          <p className="text-sm text-muted-foreground mt-1">
            {isStaleTree
              ? 'Exibindo a última leitura provada, que pode não refletir o filtro atual. Alterações estão bloqueadas até recarregar.'
              : 'Nenhuma leitura provada para exibir; isto não significa que não existam territórios.'}
          </p>
          <Button className="mt-3" variant="outline" size="sm" onClick={() => window.location.reload()}>
            Recarregar leitura
          </Button>
        </div>
      )}

      {isHierarchy && !attempt.error && shownTree && shownTree.orphanIds.length > 0 && (
        <div className="mb-4 p-3 bg-primary/5 border border-primary/20 rounded-lg">
          <p className="text-sm text-muted-foreground">
            {shownTree.orphanIds.length}{' '}
            {shownTree.orphanIds.length === 1 ? 'localização' : 'localizações'} sem
            localização-mãe nesta leitura, exibida{shownTree.orphanIds.length === 1 ? '' : 's'} na raiz.
          </p>
        </div>
      )}

      {/* Visualização especial para grupos */}
      {filterState.type === 'groups' && filterState.active === null ? (
        <GroupsView
          groups={visibleGroups}
          searchQuery={searchQuery}
          allLocations={locations}
          isToggling={isToggling}
          onToggleGroup={onToggleGroup}
          onEditGroup={onEditGroup}
        />
      ) : filterState.type === 'locations' && filterState.active === null ? (
        /* Visualização compacta para localizações */
        <LocationsView
          locations={visibleLocations}
          searchQuery={searchQuery}
          allLocations={locations}
          isToggling={isToggling}
          onToggleLocation={onToggleLocation}
        />
      ) : shownTree ? (
        /* Visualização hierárquica normal (ou última leitura provada) */
        <HierarchyView
          tree={shownTree.roots}
          groups={filteredGroups}
          groupMembers={groupMembers}
          allLocations={locations}
          searchQuery={searchQuery}
          isToggling={isToggling || attempt.error !== null}
          onToggleLocation={onToggleLocation}
          onToggleGroup={onToggleGroup}
          onEditGroup={onEditGroup}
          onToggleLocationFlag={onToggleLocationFlag}
          onToggleGroupFlag={onToggleGroupFlag}
        />
      ) : null}
    </div>
  );
}
