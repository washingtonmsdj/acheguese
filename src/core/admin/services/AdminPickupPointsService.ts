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

// Linha crua do PostgREST: nada e confiavel ate passar pelo parse
// abaixo. O schema gerado (pickup_points) marca todas as colunas
// como nao anulaveis, exceto description/notes/photo_url.
type PickupPointRow = Record<string, unknown>;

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

function contractError(detail: string): Error {
  return new Error(
    `AdminPickupPointsService: linha fora do contrato (${detail})`,
  );
}

function inputError(detail: string): Error {
  return new Error(`AdminPickupPointsService: ponto invalido (${detail})`);
}

function requiredText(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw contractError(field);
  }
  return value.trim();
}

function optionalText(value: unknown, field: string): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") throw contractError(field);
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function parseCoordinate(
  value: unknown,
  field: "latitude" | "longitude",
): number {
  // Colunas numericas podem voltar como string do PostgREST; texto
  // vazio/lixo nao vira 0/NaN afirmado como coordenada.
  const parsed =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : Number.NaN;
  const limit = field === "latitude" ? 90 : 180;
  if (!Number.isFinite(parsed) || parsed < -limit || parsed > limit) {
    throw contractError(field);
  }
  return parsed;
}

function parseCapacity(value: unknown): number {
  const parsed =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : Number.NaN;
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw contractError("capacity");
  }
  return parsed;
}

function parseBoolean(value: unknown, field: string): boolean {
  // Boolean("false") === true e Boolean(null) === false: os dois
  // inventam fato (ponto ativo/acessivel sem prova).
  if (typeof value !== "boolean") throw contractError(field);
  return value;
}

function parseTimestamp(value: unknown, field: string): string {
  if (
    typeof value !== "string" ||
    value.trim() === "" ||
    Number.isNaN(Date.parse(value))
  ) {
    throw contractError(field);
  }
  return value;
}

function parseLocationName(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "object" || Array.isArray(value)) {
    throw contractError("location");
  }
  return optionalText((value as Record<string, unknown>).name, "location.name");
}

function mapPickupPoint(row: PickupPointRow): PickupPoint {
  if (!row || typeof row !== "object" || Array.isArray(row)) {
    throw contractError("row");
  }
  return {
    id: requiredText(row.id, "id"),
    location_id: requiredText(row.location_id, "location_id"),
    location_name: parseLocationName(row.location),
    name: requiredText(row.name, "name"),
    description: optionalText(row.description, "description"),
    address: requiredText(row.address, "address"),
    latitude: parseCoordinate(row.latitude, "latitude"),
    longitude: parseCoordinate(row.longitude, "longitude"),
    type: requiredText(row.type, "type"),
    capacity: parseCapacity(row.capacity),
    has_shelter: parseBoolean(row.has_shelter, "has_shelter"),
    has_bench: parseBoolean(row.has_bench, "has_bench"),
    has_lighting: parseBoolean(row.has_lighting, "has_lighting"),
    accessibility: parseBoolean(row.accessibility, "accessibility"),
    active: parseBoolean(row.active, "active"),
    photo_url: optionalText(row.photo_url, "photo_url"),
    notes: optionalText(row.notes, "notes"),
    created_at: parseTimestamp(row.created_at, "created_at"),
    updated_at: parseTimestamp(row.updated_at, "updated_at"),
  };
}

/**
 * Leitura exaustiva (admin onda 20): pagina com `.range()` ate
 * esgotar o conjunto filtrado. Sem isto, uma consulta unica e
 * cortada pelo PostgREST em 1.000 linhas e o restante some da
 * tela em silencio. Erro ou payload sem lista em qualquer pagina
 * lanca — nenhuma lista parcial (nem vazia) disfarcada de completa.
 */
async function fetchAllPickupPointRows(
  buildQuery: () => TableClient<PickupPointRow>,
): Promise<PickupPointRow[]> {
  const rows: PickupPointRow[] = [];
  let from = 0;

  for (;;) {
    const { data, error } = await buildQuery().range(
      from,
      from + PICKUP_POINTS_PAGE_SIZE - 1,
    );
    if (error) throw error;
    if (!Array.isArray(data)) throw contractError("payload sem lista");

    rows.push(...data);
    if (data.length < PICKUP_POINTS_PAGE_SIZE) return rows;
    from += PICKUP_POINTS_PAGE_SIZE;
  }
}

function normalizeText(value?: string): string | null {
  if (value === undefined) return null;
  if (typeof value !== "string") throw inputError("texto opcional");
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function inputText(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw inputError(field);
  }
  return value.trim();
}

function inputCoordinate(
  value: unknown,
  field: "latitude" | "longitude",
): number {
  const limit = field === "latitude" ? 90 : 180;
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < -limit ||
    value > limit
  ) {
    throw inputError(field);
  }
  return value;
}

function inputCapacity(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw inputError("capacity");
  }
  return value;
}

function inputBoolean(value: unknown, field: string): boolean {
  if (typeof value !== "boolean") throw inputError(field);
  return value;
}

/** Sucesso so com a linha afetada comprovada na resposta. */
function assertAffectedRow(
  rows: unknown,
  expectedId?: string,
): void {
  const list = Array.isArray(rows) ? rows : null;
  const only = list?.length === 1 ? list[0] : null;
  const id =
    only && typeof only === "object"
      ? (only as Record<string, unknown>).id
      : null;
  if (
    typeof id !== "string" ||
    id.trim() === "" ||
    (expectedId !== undefined && id !== expectedId)
  ) {
    throw new Error(
      "Ponto de coleta nao encontrado ou sem permissao (linha nao comprovada)",
    );
  }
}

class AdminPickupPointsService {
  async getAllPickupPoints(locationId?: string | null): Promise<PickupPoint[]> {
    try {
      const filter =
        locationId === null || locationId === undefined
          ? null
          : inputText(locationId, "location_id");
      const rows = await fetchAllPickupPointRows(() => {
        let query = db
          .from<PickupPointRow>("pickup_points")
          .select(pickupPointSelect)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false });

        if (filter) {
          query = query.eq("location_id", filter);
        }

        return query;
      });

      const points = rows.map(mapPickupPoint);
      const seen = new Set<string>();
      for (const point of points) {
        if (seen.has(point.id)) throw contractError("id duplicado");
        seen.add(point.id);
      }
      return points;
    } catch (error) {
      logger.error("AdminPickupPointsService.getAllPickupPoints", error as Error, { locationId });
      throw error;
    }
  }

  async createPickupPoint(input: CreatePickupPointInput): Promise<void> {
    try {
      const payload: Record<string, unknown> = {
        location_id: inputText(input.location_id, "location_id"),
        name: inputText(input.name, "name"),
        description: normalizeText(input.description),
        address: inputText(input.address, "address"),
        latitude: inputCoordinate(input.latitude, "latitude"),
        longitude: inputCoordinate(input.longitude, "longitude"),
        type: inputText(input.type, "type"),
        capacity: inputCapacity(input.capacity),
        has_shelter: inputBoolean(input.has_shelter, "has_shelter"),
        has_bench: inputBoolean(input.has_bench, "has_bench"),
        has_lighting: inputBoolean(input.has_lighting, "has_lighting"),
        accessibility: inputBoolean(input.accessibility, "accessibility"),
        active: inputBoolean(input.active, "active"),
        notes: normalizeText(input.notes),
      };

      const { data: rows, error } = await db
        .from<PickupPointRow>("pickup_points")
        .insert(payload)
        .select("id");
      if (error) throw error;
      assertAffectedRow(rows);
    } catch (error) {
      logger.error("AdminPickupPointsService.createPickupPoint", error as Error, input);
      throw error;
    }
  }

  async updatePickupPoint(id: string, input: Partial<CreatePickupPointInput>): Promise<void> {
    try {
      const pointId = inputText(id, "id");
      const patch: Record<string, unknown> = {};

      if (input.location_id !== undefined) patch.location_id = inputText(input.location_id, "location_id");
      if (input.name !== undefined) patch.name = inputText(input.name, "name");
      if (input.description !== undefined) patch.description = normalizeText(input.description);
      if (input.address !== undefined) patch.address = inputText(input.address, "address");
      if (input.latitude !== undefined) patch.latitude = inputCoordinate(input.latitude, "latitude");
      if (input.longitude !== undefined) patch.longitude = inputCoordinate(input.longitude, "longitude");
      if (input.type !== undefined) patch.type = inputText(input.type, "type");
      if (input.capacity !== undefined) patch.capacity = inputCapacity(input.capacity);
      if (input.has_shelter !== undefined) patch.has_shelter = inputBoolean(input.has_shelter, "has_shelter");
      if (input.has_bench !== undefined) patch.has_bench = inputBoolean(input.has_bench, "has_bench");
      if (input.has_lighting !== undefined) patch.has_lighting = inputBoolean(input.has_lighting, "has_lighting");
      if (input.accessibility !== undefined) patch.accessibility = inputBoolean(input.accessibility, "accessibility");
      if (input.active !== undefined) patch.active = inputBoolean(input.active, "active");
      if (input.notes !== undefined) patch.notes = normalizeText(input.notes);

      if (Object.keys(patch).length === 0) {
        throw inputError("nenhum campo para atualizar (update vazio)");
      }

      const { data: rows, error } = await db.from<PickupPointRow>("pickup_points").update(patch).eq("id", pointId).select("id");
      if (error) throw error;
      assertAffectedRow(rows, pointId);
    } catch (error) {
      logger.error("AdminPickupPointsService.updatePickupPoint", error as Error, { id, input });
      throw error;
    }
  }

  async deletePickupPoint(id: string): Promise<void> {
    try {
      const pointId = inputText(id, "id");
      const { data: rows, error } = await db.from<PickupPointRow>("pickup_points").delete().eq("id", pointId).select("id");
      if (error) throw error;
      assertAffectedRow(rows, pointId);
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
