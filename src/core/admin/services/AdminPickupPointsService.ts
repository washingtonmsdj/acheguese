import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";

type ErrorLike = { message?: string | null; code?: string | null } | null;

type QueryPayload<TRow> = {
  data: TRow[] | null;
  error: ErrorLike;
  count?: number | null;
};

type TableClient<TRow> = PromiseLike<QueryPayload<TRow>> & {
  select(columns?: string, options?: { count?: "exact"; head?: boolean }): TableClient<TRow>;
  insert(values: Record<string, unknown> | readonly Record<string, unknown>[]): TableClient<TRow>;
  update(values: Record<string, unknown>): TableClient<TRow>;
  delete(): TableClient<TRow>;
  eq(column: string, value: unknown): TableClient<TRow>;
  order(column: string, options?: { ascending: boolean }): TableClient<TRow>;
  range(from: number, to: number): TableClient<TRow>;
};

type AdminPickupPointsDbClient = {
  from<TRow = Record<string, unknown>>(table: string): TableClient<TRow>;
};

const db = supabase as unknown as AdminPickupPointsDbClient;

export interface PickupPoint {
  id: string;
  location_id: string;
  location_name?: string | null;
  name: string;
  description: string | null;
  address: string;
  latitude: number;
  longitude: number;
  type: string;
  capacity: number;
  has_shelter: boolean;
  has_bench: boolean;
  has_lighting: boolean;
  accessibility: boolean;
  active: boolean;
  photo_url: string | null;
  notes: string | null;
  created_at: string;
  updated_at?: string;
}

export interface CreatePickupPointInput {
  location_id: string;
  name: string;
  description?: string;
  address: string;
  latitude: number;
  longitude: number;
  type: string;
  capacity: number;
  has_shelter: boolean;
  has_bench: boolean;
  has_lighting: boolean;
  accessibility: boolean;
  active: boolean;
  notes?: string;
}

type PickupPointRow = {
  id: string;
  location_id: string;
  name: string;
  description: string | null;
  address: string;
  latitude: number | string;
  longitude: number | string;
  type: string;
  capacity: number | string;
  has_shelter: boolean | null;
  has_bench: boolean | null;
  has_lighting: boolean | null;
  accessibility: boolean | null;
  active: boolean | null;
  photo_url: string | null;
  notes: string | null;
  created_at: string;
  updated_at?: string | null;
  location?: {
    name?: string | null;
  } | null;
};

const pickupPointSelect = `
  id,
  location_id,
  name,
  description,
  address,
  latitude,
  longitude,
  type,
  capacity,
  has_shelter,
  has_bench,
  has_lighting,
  accessibility,
  active,
  photo_url,
  notes,
  created_at,
  updated_at,
  location:locations(name)
`;

const PICKUP_POINTS_PAGE_SIZE = 1000;

/**
 * Leitura exaustiva (admin onda 20): pagina com `.range()` ate
 * esgotar o conjunto filtrado. Sem isto, uma consulta unica e
 * cortada pelo PostgREST em 1.000 linhas e o restante some da
 * tela em silencio. Erro em qualquer pagina devolve `null` —
 * nenhuma lista parcial disfarcada de completa.
 */
async function fetchAllPickupPointRows(
  buildQuery: () => TableClient<PickupPointRow>,
): Promise<PickupPointRow[] | null> {
  const rows: PickupPointRow[] = [];
  let from = 0;

  for (;;) {
    const { data, error } = await buildQuery().range(
      from,
      from + PICKUP_POINTS_PAGE_SIZE - 1,
    );
    // data nula sem erro nao e lista vazia: e leitura sem
    // denominador. Devolver null faz o chamador lancar em vez de
    // exibir "0 pontos" inventado.
    if (error || data === null) return null;

    const page = data;
    rows.push(...page);
    if (page.length < PICKUP_POINTS_PAGE_SIZE) return rows;
    from += PICKUP_POINTS_PAGE_SIZE;
  }
}

function normalizeText(value?: string): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed.length > 0 ? trimmed : null;
}

function requireFiniteInRange(value: number | string, min: number, max: number, field: string): number {
  const parsed = typeof value === "string" && value.trim() === "" ? Number.NaN : Number(value);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    throw new Error(`AdminPickupPointsService: ${field} invalido na leitura (${String(value)})`);
  }
  return parsed;
}

function requireBoolean(value: boolean | null, field: string): boolean {
  // null nao e "false": transformar em Inativo/sem abrigo inventa
  // estado operacional que o servidor nao afirmou.
  if (typeof value !== "boolean") {
    throw new Error(`AdminPickupPointsService: ${field} ausente na leitura`);
  }
  return value;
}

function requireCapacity(value: number | string): number {
  const parsed = requireFiniteInRange(value, 1, Number.MAX_SAFE_INTEGER, "capacity");
  if (!Number.isInteger(parsed)) {
    throw new Error(`AdminPickupPointsService: capacity nao inteira na leitura (${String(value)})`);
  }
  return parsed;
}

function validatePickupPointInput(
  input: Partial<CreatePickupPointInput>,
  requireAll: boolean,
): void {
  const textFields = ["location_id", "name", "address", "type"] as const;
  for (const field of textFields) {
    const value = input[field];
    if (value === undefined) {
      if (requireAll) throw new Error(`AdminPickupPointsService: ${field} obrigatorio`);
    } else if (typeof value !== "string" || value.trim() === "") {
      throw new Error(`AdminPickupPointsService: ${field} obrigatorio`);
    }
  }
  if (input.latitude !== undefined || requireAll) {
    requireFiniteInRange(input.latitude as number, -90, 90, "latitude");
  }
  if (input.longitude !== undefined || requireAll) {
    requireFiniteInRange(input.longitude as number, -180, 180, "longitude");
  }
  if (input.capacity !== undefined || requireAll) {
    requireCapacity(input.capacity as number);
  }
}

function mapPickupPoint(row: PickupPointRow): PickupPoint {
  return {
    id: row.id,
    location_id: row.location_id,
    location_name: row.location?.name ?? null,
    name: row.name,
    description: row.description,
    address: row.address,
    latitude: requireFiniteInRange(row.latitude, -90, 90, "latitude"),
    longitude: requireFiniteInRange(row.longitude, -180, 180, "longitude"),
    type: row.type,
    capacity: requireCapacity(row.capacity),
    has_shelter: requireBoolean(row.has_shelter, "has_shelter"),
    has_bench: requireBoolean(row.has_bench, "has_bench"),
    has_lighting: requireBoolean(row.has_lighting, "has_lighting"),
    accessibility: requireBoolean(row.accessibility, "accessibility"),
    active: requireBoolean(row.active, "active"),
    photo_url: row.photo_url,
    notes: row.notes,
    created_at: row.created_at,
    updated_at: row.updated_at ?? undefined,
  };
}

class AdminPickupPointsService {
  async getAllPickupPoints(locationId?: string | null): Promise<PickupPoint[]> {
    try {
      const rows = await fetchAllPickupPointRows(() => {
        let query = db
          .from<PickupPointRow>("pickup_points")
          .select(pickupPointSelect)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false });

        if (locationId) {
          query = query.eq("location_id", locationId);
        }

        return query;
      });

      if (!rows) {
        throw new Error(
          "AdminPickupPointsService.getAllPickupPoints: falha ao ler os pontos de embarque",
        );
      }

      return rows.map(mapPickupPoint);
    } catch (error) {
      logger.error("AdminPickupPointsService.getAllPickupPoints", error as Error, { locationId });
      throw error;
    }
  }

  async createPickupPoint(input: CreatePickupPointInput): Promise<void> {
    try {
      validatePickupPointInput(input, true);
      const payload: Record<string, unknown> = {
        location_id: input.location_id,
        name: input.name.trim(),
        description: normalizeText(input.description),
        address: input.address.trim(),
        latitude: input.latitude,
        longitude: input.longitude,
        type: input.type,
        capacity: input.capacity,
        has_shelter: input.has_shelter,
        has_bench: input.has_bench,
        has_lighting: input.has_lighting,
        accessibility: input.accessibility,
        active: input.active,
        notes: normalizeText(input.notes),
      };

      // Ack exato: sem .select("id") um insert filtrado nao
      // devolve linha e a tela anunciava "criado com sucesso"
      // sem prova de que o ponto existe.
      const { data: rows, error } = await db
        .from<PickupPointRow>("pickup_points")
        .insert(payload)
        .select("id");
      if (error) throw error;
      if (!rows || rows.length !== 1 || !rows[0]?.id) {
        throw new Error("Ponto de embarque nao foi criado (sem confirmacao do servidor)");
      }
    } catch (error) {
      logger.error("AdminPickupPointsService.createPickupPoint", error as Error, input);
      throw error;
    }
  }

  async updatePickupPoint(id: string, input: Partial<CreatePickupPointInput>): Promise<void> {
    try {
      validatePickupPointInput(input, false);
      const patch: Record<string, unknown> = {};

      if (input.location_id !== undefined) patch.location_id = input.location_id;
      if (input.name !== undefined) patch.name = input.name.trim();
      if (input.description !== undefined) patch.description = normalizeText(input.description);
      if (input.address !== undefined) patch.address = input.address.trim();
      if (input.latitude !== undefined) patch.latitude = input.latitude;
      if (input.longitude !== undefined) patch.longitude = input.longitude;
      if (input.type !== undefined) patch.type = input.type;
      if (input.capacity !== undefined) patch.capacity = input.capacity;
      if (input.has_shelter !== undefined) patch.has_shelter = input.has_shelter;
      if (input.has_bench !== undefined) patch.has_bench = input.has_bench;
      if (input.has_lighting !== undefined) patch.has_lighting = input.has_lighting;
      if (input.accessibility !== undefined) patch.accessibility = input.accessibility;
      if (input.active !== undefined) patch.active = input.active;
      if (input.notes !== undefined) patch.notes = normalizeText(input.notes);

      if (Object.keys(patch).length === 0) {
        throw new Error("Nenhuma alteracao para salvar no ponto de embarque");
      }

      const { data: rows, error } = await db.from<PickupPointRow>("pickup_points").update(patch).eq("id", id).select("id");
      if (error) throw error;
      if (!rows || rows.length !== 1 || !rows[0]?.id) throw new Error("Ponto de coleta nao encontrado ou sem permissao");
    } catch (error) {
      logger.error("AdminPickupPointsService.updatePickupPoint", error as Error, { id, input });
      throw error;
    }
  }

  async deletePickupPoint(id: string): Promise<void> {
    try {
      const { data: rows, error } = await db.from<PickupPointRow>("pickup_points").delete().eq("id", id).select("id");
      if (error) throw error;
      if (!rows || rows.length !== 1 || !rows[0]?.id) throw new Error("Ponto de coleta nao encontrado ou sem permissao");
    } catch (error) {
      logger.error("AdminPickupPointsService.deletePickupPoint", error as Error, { id });
      throw error;
    }
  }

  async togglePickupPointActive(id: string, active: boolean): Promise<void> {
    await this.updatePickupPoint(id, { active });
  }
}

export const adminPickupPointsService = new AdminPickupPointsService();
