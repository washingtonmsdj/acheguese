import { logger } from "@/shared/utils/logger";
import { supabase, type Database } from "@/integrations/supabase";

export interface LocationRecord {
  id: string;
  name: string;
  type: "country" | "state" | "city" | "district" | "neighborhood";
  parent_id?: string;
  slug: string;
  created_at: string;
}

type LocationRow = Database["public"]["Tables"]["locations"]["Row"];

export type PublicRoutingLocationRecord = Pick<
  LocationRow,
  "id" | "type" | "status" | "geographic_path" | "metadata"
>;

type LocationWithChildren = LocationRecord & { children?: LocationWithChildren[] };

const COMPLETE_READ_PAGE_SIZE = 1000;
const PUBLIC_ROUTING_LOCATION_SELECT =
  "id,type,status,geographic_path,metadata" as const;
/** Projeção enxuta do read model interativo: só os campos de LocationRecord. */
const LOCATION_RECORD_SELECT =
  "id,name,type,parent_id,slug,created_at" as const;

type LeanPageResult = {
  data: LocationRecord[] | null;
  error: { message: string } | null;
};

const LOCATION_TYPES = new Set([
  "country",
  "state",
  "city",
  "district",
  "neighborhood",
]);

function invalidResponse(label: string): Error {
  return new Error(
    `Resposta inválida em LocationsReadService.${label}: payload não prova a leitura completa.`,
  );
}

/**
 * Erro != vazio: `data: null` sem `error`, linha sem identidade ou ID
 * repetido entre páginas não podem virar nível/catálogo vazio ou truncado
 * apresentado como completo.
 */
function requireLocationPage(
  data: unknown,
  label: string,
  seen: Set<string>,
): LocationRecord[] {
  if (!Array.isArray(data)) throw invalidResponse(label);
  for (const row of data as Array<Record<string, unknown>>) {
    if (
      !row ||
      typeof row.id !== "string" ||
      !row.id.trim() ||
      typeof row.name !== "string" ||
      typeof row.slug !== "string" ||
      typeof row.type !== "string" ||
      !LOCATION_TYPES.has(row.type) ||
      (row.parent_id !== null &&
        row.parent_id !== undefined &&
        (typeof row.parent_id !== "string" || !row.parent_id.trim())) ||
      seen.has(row.id)
    ) {
      throw invalidResponse(label);
    }
    seen.add(row.id);
  }
  return data as LocationRecord[];
}

export class LocationsReadService {
  /**
   * @deprecated Catálogo inteiro em superfície interativa amplifica a rota
   * degradada (#305) e a leitura antiga truncava em 1000 linhas. Prefira
   * getByParent/getRoots (por nível) ou getByType. Mantido só para
   * compatibilidade, agora paginado e com projeção enxuta.
   */
  static async getAll(): Promise<LocationRecord[]> {
    return this.getAllComplete();
  }

  /** Raízes da hierarquia (parent_id nulo): primeira tela do seletor. */
  static async getRoots(): Promise<LocationRecord[]> {
    return this.getByParent(null);
  }

  /**
   * Filhos diretos de um pai (ou raízes, com null), projeção enxuta e
   * paginação completa — seletor territorial lê nível a nível, sem varrer
   * o catálogo inteiro nem truncar em 1000.
   */
  static async getByParent(
    parentId: string | null,
  ): Promise<LocationRecord[]> {
    if (parentId !== null && !parentId.trim()) {
      throw new Error("parent_id inválido em LocationsReadService.getByParent.");
    }
    return this.fetchLeanPages("getByParent", (from, to) => {
      const base = supabase
        .from("locations")
        .select(LOCATION_RECORD_SELECT)
        .order("name")
        .order("id");
      const filtered =
        parentId === null
          ? base.is("parent_id", null)
          : base.eq("parent_id", parentId);
      return filtered.range(from, to) as PromiseLike<LeanPageResult>;
    });
  }

  private static async fetchLeanPages(
    label: string,
    fetchPage: (from: number, to: number) => PromiseLike<LeanPageResult>,
  ): Promise<LocationRecord[]> {
    const rows: LocationRecord[] = [];
    const seen = new Set<string>();
    let offset = 0;
    while (true) {
      const { data, error } = await fetchPage(
        offset,
        offset + COMPLETE_READ_PAGE_SIZE - 1,
      );
      if (error) {
        logger.error(`LocationsReadService.${label}`, error, { offset });
        throw error;
      }
      const page = requireLocationPage(data, label, seen);
      rows.push(...page);
      if (page.length < COMPLETE_READ_PAGE_SIZE) break;
      offset += page.length;
    }
    return rows;
  }

  /**
   * Leitura exaustiva para tarefas offline/build que precisam do catálogo inteiro.
   *
   * Não usar em superfícies interativas: o projeto limita respostas PostgREST a
   * 1000 linhas por requisição e o catálogo territorial é muito maior que isso.
   * A paginação avança pelo número efetivamente retornado e usa count exato para
   * continuar correta mesmo se o limite remoto for reduzido no futuro.
   */
  static async getAllComplete(): Promise<LocationRecord[]> {
    const rows: LocationRecord[] = [];
    const seen = new Set<string>();
    let offset = 0;
    let expectedTotal: number | null = null;

    while (expectedTotal === null || offset < expectedTotal) {
      const { data, error, count } = await supabase
        .from("locations")
        .select(LOCATION_RECORD_SELECT, { count: "exact" })
        .order("name")
        .order("id")
        .range(offset, offset + COMPLETE_READ_PAGE_SIZE - 1);

      if (error) {
        logger.error("LocationsReadService.getAllComplete", error, {
          offset,
          expectedTotal,
        });
        throw error;
      }

      // Sem count exato válido não há prova de completude: catálogo
      // vazio/truncado nunca é sucesso. Count que muda no meio da leitura
      // também invalida a prova.
      if (
        typeof count !== "number" ||
        !Number.isInteger(count) ||
        count < 0 ||
        (expectedTotal !== null && count !== expectedTotal)
      ) {
        throw invalidResponse("getAllComplete");
      }
      expectedTotal = count;
      const page = requireLocationPage(data, "getAllComplete", seen);

      if (page.length === 0) {
        if (expectedTotal !== null && offset < expectedTotal) {
          throw new Error(
            `LocationsReadService.getAllComplete stopped at ${offset}/${expectedTotal} rows.`,
          );
        }
        break;
      }

      rows.push(...page);
      offset += page.length;
    }

    if (expectedTotal === null || rows.length !== expectedTotal) {
      throw new Error(
        `LocationsReadService.getAllComplete stopped at ${rows.length}/${expectedTotal ?? "?"} rows.`,
      );
    }
    return rows;
  }

  /**
   * Projeção exaustiva mínima para geração offline de rotas públicas/sitemap.
   *
   * Usa paginação por cursor em geographic_path, que é unique no schema.
   * Isso evita o COUNT exato e OFFSET progressivo do PostgREST — ambos
   * desnecessários para um catálogo de build e historicamente próximos do
   * statement_timeout em produção. A leitura continua correta mesmo se o
   * provider reduzir o max_rows, porque cada página avança pelo último cursor
   * retornado e só termina quando a próxima página vier vazia.
   */
  static async getAllCompleteForPublicRouting(): Promise<
    PublicRoutingLocationRecord[]
  > {
    const rows: PublicRoutingLocationRecord[] = [];
    const seen = new Set<string>();
    let cursor: string | null = null;

    while (true) {
      let query = supabase
        .from("locations")
        .select(PUBLIC_ROUTING_LOCATION_SELECT)
        .in("type", ["city", "district", "neighborhood"])
        .eq("status", "active")
        .order("geographic_path")
        .limit(COMPLETE_READ_PAGE_SIZE);

      if (cursor !== null) {
        query = query.gt("geographic_path", cursor);
      }

      const { data, error } = await query;

      if (error) {
        logger.error(
          "LocationsReadService.getAllCompleteForPublicRouting",
          error,
          { cursor },
        );
        throw error;
      }

      if (!Array.isArray(data)) {
        throw invalidResponse("getAllCompleteForPublicRouting");
      }
      const page = data as PublicRoutingLocationRecord[];
      if (page.length === 0) break;

      // Todo path da página precisa ser válido e estritamente crescente:
      // um path inválido/duplicado no meio geraria rota falsa ou omitida
      // no sitemap apresentado como completo.
      let previous = cursor;
      for (const row of page) {
        if (
          !row ||
          typeof row.id !== "string" ||
          !row.id.trim() ||
          seen.has(row.id) ||
          typeof row.geographic_path !== "string" ||
          !row.geographic_path.trim() ||
          (previous !== null && row.geographic_path <= previous)
        ) {
          throw invalidResponse("getAllCompleteForPublicRouting");
        }
        seen.add(row.id);
        previous = row.geographic_path;
      }
      const nextCursor = page[page.length - 1]?.geographic_path;
      if (!nextCursor) {
        throw invalidResponse("getAllCompleteForPublicRouting");
      }

      rows.push(...page);
      cursor = nextCursor;
    }

    return rows;
  }

  static async getById(id: string): Promise<LocationRecord | null> {
    if (!id?.trim()) {
      throw new Error("id inválido em LocationsReadService.getById.");
    }
    const { data, error } = await supabase
      .from("locations")
      .select(LOCATION_RECORD_SELECT)
      .eq("id", id)
      .single();

    if (error) {
      // Ausência genuína é null (contrato do método); qualquer outro erro
      // propaga — nunca vira "location não existe".
      if ((error as { code?: string }).code === "PGRST116") return null;
      logger.error("LocationsReadService.getById", error);
      throw error;
    }

    if (!data || typeof data !== "object" || data.id !== id) {
      throw invalidResponse("getById");
    }
    return data as LocationRecord;
  }

  static async getByType(type: LocationRecord["type"]): Promise<LocationRecord[]> {
    if (!LOCATION_TYPES.has(type)) {
      throw new Error("type inválido em LocationsReadService.getByType.");
    }
    return this.fetchLeanPages("getByType", (from, to) =>
      supabase
        .from("locations")
        .select(LOCATION_RECORD_SELECT)
        .eq("type", type)
        .order("name")
        .order("id")
        .range(from, to) as PromiseLike<LeanPageResult>,
    );
  }

  /**
   * @deprecated Árvore completa exige o catálogo inteiro; navegação
   * interativa deve descer por getByParent nível a nível (#305).
   */
  static async getTree(): Promise<LocationWithChildren[]> {
    const locations = await this.getAllComplete();
    const tree: LocationWithChildren[] = [];
    const map = new Map<string, LocationWithChildren>();

    for (const location of locations) {
      map.set(location.id, { ...location, children: [] });
    }

    for (const location of locations) {
      const node = map.get(location.id);
      if (!node) continue;

      if (location.parent_id) {
        const parent = map.get(location.parent_id);
        if (!parent) {
          throw new Error(
            `LocationsReadService.getTree: location órfã ${location.id} (pai ${location.parent_id} ausente do catálogo).`,
          );
        }
        parent.children = parent.children || [];
        parent.children.push(node);
      } else {
        tree.push(node);
      }
    }

    // Ciclo de parent_id deixaria nós fora de qualquer raiz: árvore
    // incompleta nunca é apresentada como completa.
    let reachable = 0;
    const stack = [...tree];
    while (stack.length > 0) {
      const node = stack.pop();
      if (!node) break;
      reachable += 1;
      stack.push(...(node.children ?? []));
    }
    if (reachable !== locations.length) {
      throw new Error(
        "LocationsReadService.getTree: ciclo de parent_id no catálogo territorial.",
      );
    }

    return tree;
  }
}
