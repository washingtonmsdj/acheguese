/**
 * 📦 CLASSIFIEDS MAPPERS - SSOT Data Transformation
 *
 * Mapeadores centralizados para transformação de dados de classificados.
 * Elimina duplicação de lógica de mapeamento entre hooks.
 *
 * @version 1.0.0 - SSOT Mapper
 */

import type { ClassifiedData } from "./types";
import type { ClassificadoWithVendedor } from "../hooks/useClassificados";

/**
 * Mapeia dados brutos do serviço para formato ClassificadoWithVendedor
 * SSOT para transformação de dados de classificados
 */
/**
 * Par de coordenadas provado ou ausência declarada (onda 295B):
 * latitude/longitude só atravessam juntas, finitas e dentro do
 * intervalo geográfico. Metade do par, NaN ou fora do intervalo
 * vira null/null — nunca um ponto inventado no mapa. 0 é
 * coordenada válida (equador/Greenwich), não ausência.
 */
function mapCoordinates(data: ClassifiedData): {
  latitude: number | null;
  longitude: number | null;
} {
  const { latitude, longitude } = data;
  const valid =
    typeof latitude === "number" &&
    Number.isFinite(latitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    typeof longitude === "number" &&
    Number.isFinite(longitude) &&
    longitude >= -180 &&
    longitude <= 180;
  return valid
    ? { latitude, longitude }
    : { latitude: null, longitude: null };
}

export function mapToClassificadoWithVendedor(
  data: ClassifiedData,
): ClassificadoWithVendedor {
  const { latitude, longitude } = mapCoordinates(data);
  return {
    id: data.id,
    public_id: data.public_id || "",
    slug: data.slug || "",
    titulo: data.title,
    descricao: data.description,
    preco: data.price,
    categoria: data.category,
    condition: data.condition || undefined,
    fotos: data.photos,
    status: data.status || (data.is_active ? "active" : "inactive"),
    bairro: data.territory.name,
    // Campos declarados em ClassificadoWithVendedor que o mapper
    // descartava (onda 295B): sem latitude/longitude o botão
    // "ver no mapa" do card nunca aparecia, mesmo com coordenadas
    // gravadas; sem location_id/seller_id/updated_at qualquer
    // consumidor lia undefined fingindo ausência.
    location_id: data.location_id,
    seller_id: data.seller_id,
    latitude,
    longitude,
    created_at: data.created_at,
    updated_at: data.updated_at,
    geographic_path: data.territory.geographic_path,
    category_slug: data.category_slug,
    subcategory_slug: data.subcategory_slug,
    vendedor: {
      id: data.seller_id,
      nome: data.seller_name || "",
      avatar_url: data.seller_avatar || null,
    },
  };
}

/**
 * Mapeia array de dados brutos para array de ClassificadoWithVendedor
 */
export function mapToClassificadoList(
  data: ClassifiedData[],
): ClassificadoWithVendedor[] {
  return data.map(mapToClassificadoWithVendedor);
}
