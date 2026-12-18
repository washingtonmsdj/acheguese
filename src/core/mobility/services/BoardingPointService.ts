import { supabase } from "@/integrations/supabase";
import {
  normalizeBoardingPointLimit,
  resolveBoardingPointLocationId,
  resolveRecentPickupLocationRows,
  type ResolvedPickupLocation,
  type ResolvedRecentPickupLocation,
} from "./boardingPoint";

export interface BoardingPointSuggestionInput {
  name: string;
  address: string;
}

export interface BoardingPointSummary {
  id: string;
  name: string;
  description: string;
  type: "mercado" | "praca" | "padaria" | "escola" | "igreja" | "cafe" | "outro";
  address: string;
  rides_count: number;
}

const RECENT_BOARDING_POINT_SAMPLE_LIMIT = 300;

function classifyLocationType(locationName: string, locationType?: string): BoardingPointSummary["type"] {
  const normalized = `${locationType ?? ""} ${locationName}`.toLowerCase();
  if (normalized.includes("mercado") || normalized.includes("supermercado")) return "mercado";
  if (normalized.includes("praça") || normalized.includes("praca") || normalized.includes("parque")) return "praca";
  if (normalized.includes("padaria")) return "padaria";
  if (normalized.includes("escola") || normalized.includes("colégio") || normalized.includes("colegio")) return "escola";
  if (normalized.includes("igreja") || normalized.includes("templo")) return "igreja";
  if (normalized.includes("cafe") || normalized.includes("cafeteria")) return "cafe";
  return "outro";
}

// Projecao exata do consumo da agregacao (travada em directReadProjections.spec):
// de ride_requests so pickup_location_id; do join de locations so id
// (fallback do locationId), name, full_name (endereco) e type (classificacao).
// A coluna de caminho geografico da location nao tem nenhum leitor e nao e baixada.
async function listRecentPickupLocations(): Promise<ResolvedRecentPickupLocation[]> {
  const { data, error } = await supabase
    .from("ride_requests")
    .select(`
      pickup_location_id,
      pickup_location:locations!ride_requests_pickup_location_id_fkey (
        id,
        name,
        full_name,
        type
      )
    `)
    .not("pickup_location_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(RECENT_BOARDING_POINT_SAMPLE_LIMIT);

  if (error) throw error;
  // Erro != vazio (onda289b): payload nao-lista sem erro e leitura
  // malformada, nunca "nenhum ponto" — o painel tem estado de erro
  // proprio (isError + retry) que so acende se a falha propagar.
  if (!Array.isArray(data)) {
    throw new Error("[BoardingPointService] Resposta inesperada ao listar pontos de embarque");
  }
  // Fail-closed read barrier (onda36): every row is proven field by field
  // by boardingPoint.ts — no integral cast over the raw query result.
  return resolveRecentPickupLocationRows(data);
}

export class BoardingPointService {
  // Erro de leitura PROPAGA (erro != vazio): o painel do passageiro já
  // tem estado de erro + retry; devolver [] aqui afirmava "nenhum ponto
  // nesta categoria" numa falha de banco/rede.
  static async listRecentFrequentPoints(limit = 20): Promise<BoardingPointSummary[]> {
    const data = await listRecentPickupLocations();

    const aggregate = new Map<string, { location: ResolvedPickupLocation; ridesCount: number }>();
    for (const row of data) {
      const locationId = resolveBoardingPointLocationId(row);
      if (!locationId) continue;

      const existing = aggregate.get(locationId);
      if (existing) {
        existing.ridesCount += 1;
      } else {
        aggregate.set(locationId, {
          location: row.location,
          ridesCount: 1,
        });
      }

      return Array.from(aggregate.entries())
        .map(([id, value]) => {
          const locationName = value.location.name;
          const address = value.location.fullName ?? locationName;
          return {
            id,
            name: locationName,
            description: "Ponto recorrente entre as corridas recentes analisadas",
            type: classifyLocationType(locationName, value.location.type),
            address,
            rides_count: value.ridesCount,
          } satisfies BoardingPointSummary;
        })
        .sort((left, right) => right.rides_count - left.rides_count)
        .slice(0, normalizeBoardingPointLimit(limit));
    } catch (error) {
      // Nunca converter falha em lista vazia: [] afirmaria "nenhum ponto
      // nesta categoria" e esconderia o estado de erro do painel.
      logger.error("[BoardingPointService] Unexpected error listing boarding points:", error);
      throw error;
    }

    return Array.from(aggregate.entries())
      .map(([id, value]) => {
        const locationName = value.location.name;
        const address = value.location.fullName ?? locationName;
        return {
          id,
          name: locationName,
          description: "Ponto recorrente entre as corridas recentes analisadas",
          type: classifyLocationType(locationName, value.location.type),
          address,
          rides_count: value.ridesCount,
        } satisfies BoardingPointSummary;
      })
      .sort((left, right) => right.rides_count - left.rides_count)
      .slice(0, normalizeBoardingPointLimit(limit));
  }

  static async submitSuggestion(_input: BoardingPointSuggestionInput): Promise<{ accepted: boolean }> {
    // Sem tabela canônica de sugestões no banco no momento.
    return { accepted: false };
  }
}
