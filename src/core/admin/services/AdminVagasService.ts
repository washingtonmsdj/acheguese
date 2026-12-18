import { supabase } from "@/integrations/supabase";
import type { Tables, TablesUpdate } from "@/integrations/supabase";
import { VagaPublicationDistributionService } from "@/core/work-opportunities/services/VagaPublicationDistributionService";
import { logger } from "@/shared/utils/logger";
import { buildSafeOrILikeFilter } from "@/shared/utils/sqlSanitization";
import {
  sanitizeSalarioTexto,
  sanitizeSalaryRange,
} from "@/core/classifieds/jobs/services/vagaSalary";
import {
  assertValidVagaStatus,
  normalizeVagaContrato,
  normalizeVagaHighlightType,
  normalizeVagaModalidade,
  normalizeVagaNivel,
  normalizeVagaStatus,
  normalizeVagaUrgencia,
} from "@/core/classifieds/jobs/services/vagaEnums";
import {
  sanitizeExpiresAt,
  sanitizeRequiredVagaDate,
  sanitizeStringList,
  sanitizeVagaDate,
  sanitizeVagaContactEmail,
  sanitizeVagaContactPhone,
  sanitizeVagaHttpUrl,
  sanitizeVagaRequiredText,
  VAGA_DESCRICAO_MAX_LENGTH,
  VAGA_EMPRESA_NOME_MAX_LENGTH,
  VAGA_TITULO_MAX_LENGTH,
} from "@/core/classifieds/jobs/services/vagaQuantityExpiry";

export type VagaStatus =
  | "draft"
  | "pending_review"
  | "published"
  | "paused"
  | "closed"
  | "expired"
  | "rejected"
  | "removed";

export type VagaContrato = "CLT" | "PJ" | "estagio" | "temporario" | "freelancer" | "aprendiz";
export type VagaModalidade = "presencial" | "hibrido" | "remoto";
export type VagaNivel =
  | "junior"
  | "pleno"
  | "senior"
  | "especialista"
  | "gerente"
  | "diretor"
  | "estagio"
  | "auxiliar";
export type VagaUrgencia = "normal" | "urgente" | "extrema";
export type VagaHighlightType = "none" | "premium" | "sponsored" | "featured";

export interface VagaStats {
  total: number;
  draft: number;
  pendingReview: number;
  published: number;
  paused: number;
  closed: number;
  expired: number;
  rejected: number;
  removed: number;
  urgentes: number;
  destaques: number;
  byContrato: Record<string, number>;
  byModalidade: Record<string, number>;
  byNivel: Record<string, number>;
}

export interface AdminVaga {
  id: string;
  titulo: string;
  empresa: string;
  descricao: string;
  locationId: string;
  location?: {
    id: string;
    name: string;
    type: string;
  };
  contrato: VagaContrato;
  modalidade: VagaModalidade;
  nivel: VagaNivel;
  tags: string[];
  salarioTexto?: string;
  salarioMin?: number;
  salarioMax?: number;
  beneficios: string[];
  contatoEmail?: string;
  contatoWhatsapp?: string;
  contatoUrl?: string;
  status: VagaStatus;
  urgencia: VagaUrgencia;
  highlightType: VagaHighlightType;
  createdAt: Date;
  updatedAt: Date;
  publishedAt?: Date;
  expiresAt?: Date;
}

export interface GetVagasParams {
  page?: number;
  limit?: number;
  search?: string;
  contrato?: VagaContrato;
  modalidade?: VagaModalidade;
  nivel?: VagaNivel;
  status?: VagaStatus;
  urgente?: boolean;
  destaque?: boolean;
}

type ErrorLike = { message?: string | null; code?: string | null } | null;

type QueryPayload<TRow> = {
  data: TRow[] | null;
  error: ErrorLike;
  count?: number | null;
};

type TableClient<TRow> = PromiseLike<QueryPayload<TRow>> & {
  select(columns?: string, options?: { count?: "exact"; head?: boolean }): TableClient<TRow>;
  update(values: Record<string, unknown>): TableClient<TRow>;
  eq(column: string, value: unknown): TableClient<TRow>;
  neq(column: string, value: unknown): TableClient<TRow>;
  in(column: string, values: readonly unknown[]): TableClient<TRow>;
  or(filters: string): TableClient<TRow>;
  order(column: string, options?: { ascending: boolean }): TableClient<TRow>;
  range(from: number, to: number): TableClient<TRow>;
  not(column: string, operator: string, value: unknown): TableClient<TRow>;
  gte(column: string, value: unknown): TableClient<TRow>;
  lte(column: string, value: unknown): TableClient<TRow>;
};

type AdminVagasDbClient = {
  from<TRow = Record<string, unknown>>(table: string): TableClient<TRow>;
};

const db = supabase as unknown as AdminVagasDbClient;

// Conjuntos canonicos de contrato/modalidade/nivel vivem em
// vagaEnums (onda 22) — VAGA_CONTRATOS/VAGA_MODALIDADES/VAGA_NIVEIS
// locais foram aposentados pra nao divergir do mapper publico.
// Idem status/urgencia/highlight_type (onda 23) — VAGA_STATUSES/
// VAGA_URGENCIAS/VAGA_HIGHLIGHT_TYPES locais aposentados; o admin
// usa os mesmos normalizadores do mapper publico.

type VagaRow = Tables<"vagas"> & {
  empresa_nome?: string | null;
  application_email?: string | null;
  application_whatsapp?: string | null;
  application_url?: string | null;
  closed_at?: string | null;
  location?: LocationSummaryRow | readonly LocationSummaryRow[] | null;
};

type VagaUpdateRow = Omit<
  TablesUpdate<"vagas">,
  "status" | "contrato" | "modalidade" | "nivel" | "urgencia" | "highlight_type"
> & {
  status?: VagaStatus;
  contrato?: VagaContrato;
  modalidade?: VagaModalidade;
  nivel?: VagaNivel;
  urgencia?: VagaUrgencia;
  highlight_type?: VagaHighlightType;
  empresa_nome?: string | null;
  application_email?: string | null;
  application_whatsapp?: string | null;
  application_url?: string | null;
  closed_at?: string | null;
};

type LocationSummaryRow = {
  id: string;
  name: string;
  type: string;
};

const vagaSelect = `
  *,
  location:locations(
    id,
    name,
    type
  )
`;

// Pagina de esgotamento das leituras agregadas (onda 18). Uma
// consulta sem range ao PostgREST devolve no maximo 1000 linhas:
// qualquer numero derivado de uma consulta unica e, na verdade,
// o numero de uma janela silenciosa. O desenho e o das ondas
// 9/10b/11: paginar com ordem estavel ate esgotar o conjunto.
// Erro em qualquer pagina devolve null e quem chamou lanca
// (onda 292B: getVagasExpirando devolvia [] e a aba afirmava
// "nenhuma vaga expirando" numa falha de leitura).
const AGGREGATE_PAGE_SIZE = 1000;

async function fetchAllVagaRows<TRow>(
  buildQuery: () => TableClient<TRow>,
): Promise<TRow[] | null> {
  const rows: TRow[] = [];
  let from = 0;

  for (;;) {
    const { data, error } = await buildQuery().range(
      from,
      from + AGGREGATE_PAGE_SIZE - 1,
    );
    // Erro ou payload nulo sem erro nao e conjunto vazio: stats
    // zeradas / lista vazia seriam numero inventado.
    if (error || !Array.isArray(data)) return null;
    const page = data;
    rows.push(...page);
    if (page.length < AGGREGATE_PAGE_SIZE) return rows;
    from += AGGREGATE_PAGE_SIZE;
  }
}

function isOneOf<TValue extends string>(
  value: string | null | undefined,
  options: readonly TValue[],
): value is TValue {
  return typeof value === "string" && (options as readonly string[]).includes(value);
}

// Ciclo de vida/destaque (onda 23): canonizacao unica de
// vagaEnums — o admin tinha conjuntos e normalizadores proprios
// pros tres; agora usa os mesmos do mapper publico, com os
// mesmos fallbacks ('draft'/'normal'/'none').
function normalizeStatus(value: string | null | undefined): VagaStatus {
  return normalizeVagaStatus(value) ?? "draft";
}

// Classificacao (onda 22): canonizacao unica de vagaEnums — o
// admin ja so aceitava o canonico, mas com implementacao propria;
// agora admin e mapper publico usam os mesmos normalizadores
// (alias legado vira canonico nos dois, fallback identico).
function normalizeContrato(value: string | null | undefined): VagaContrato {
  return normalizeVagaContrato(value) ?? "CLT";
}

function normalizeModalidade(value: string | null | undefined): VagaModalidade {
  return normalizeVagaModalidade(value) ?? "presencial";
}

function normalizeNivel(value: string | null | undefined): VagaNivel {
  return normalizeVagaNivel(value) ?? "junior";
}

function normalizeUrgencia(value: string | null | undefined): VagaUrgencia {
  return normalizeVagaUrgencia(value) ?? "normal";
}

function normalizeHighlightType(value: string | null | undefined): VagaHighlightType {
  return normalizeVagaHighlightType(value) ?? "none";
}

function normalizeLocation(
  location: VagaRow["location"],
): AdminVaga["location"] | undefined {
  const resolved = Array.isArray(location) ? location[0] : location;
  if (!resolved) return undefined;
  return {
    id: resolved.id,
    name: resolved.name,
    type: resolved.type,
  };
}

function mapRowToAdminVaga(row: VagaRow): AdminVaga {
  return {
    id: row.id,
    titulo: sanitizeVagaRequiredText(row.titulo, VAGA_TITULO_MAX_LENGTH),
    empresa: sanitizeVagaRequiredText(row.empresa_nome ?? row.empresa, VAGA_EMPRESA_NOME_MAX_LENGTH) || "Empresa nao informada",
    descricao: sanitizeVagaRequiredText(row.descricao, VAGA_DESCRICAO_MAX_LENGTH),
    locationId: row.location_id,
    location: normalizeLocation(row.location),
    contrato: normalizeContrato(row.contrato),
    modalidade: normalizeModalidade(row.modalidade),
    nivel: normalizeNivel(row.nivel),
    tags: sanitizeStringList(row.tags),
    salarioTexto: sanitizeSalarioTexto(row.salario_texto),
    ...sanitizeSalaryRange(row.salario_min, row.salario_max),
    beneficios: sanitizeStringList(row.beneficios),
    contatoEmail: sanitizeVagaContactEmail(row.application_email) ?? sanitizeVagaContactEmail(row.contato_email),
    contatoWhatsapp: sanitizeVagaContactPhone(row.application_whatsapp) ?? sanitizeVagaContactPhone(row.contato_whatsapp),
    contatoUrl: sanitizeVagaHttpUrl(row.application_url) ?? sanitizeVagaHttpUrl(row.contato_url),
    status: normalizeStatus(row.status),
    urgencia: normalizeUrgencia(row.urgencia),
    highlightType: normalizeHighlightType(row.highlight_type ?? (row.destaque ? "premium" : "none")),
    createdAt: sanitizeRequiredVagaDate(row.created_at, row.updated_at, row.published_at),
    updatedAt: sanitizeRequiredVagaDate(row.updated_at, row.created_at),
    publishedAt: sanitizeVagaDate(row.published_at),
    expiresAt: sanitizeExpiresAt(row.expires_at),
  };
}

export class AdminVagasService {
  static async getStats(): Promise<VagaStats> {
    try {
      const rows = await fetchAllVagaRows<
        Pick<VagaRow, "status" | "urgencia" | "highlight_type" | "contrato" | "modalidade" | "nivel">
      >(() =>
        db
          .from<Pick<VagaRow, "status" | "urgencia" | "highlight_type" | "contrato" | "modalidade" | "nivel">>(
            "vagas",
          )
          .select("status, urgencia, highlight_type, contrato, modalidade, nivel")
          .order("id", { ascending: true }),
      );

      if (!rows) {
        throw new Error("AdminVagasService.getStats: falha ao ler as vagas");
      }
      const stats: VagaStats = {
        total: rows.length,
        draft: 0,
        pendingReview: 0,
        published: 0,
        paused: 0,
        closed: 0,
        expired: 0,
        rejected: 0,
        removed: 0,
        urgentes: 0,
        destaques: 0,
        byContrato: {},
        byModalidade: {},
        byNivel: {},
      };

      for (const row of rows) {
        switch (normalizeStatus(row.status)) {
          case "draft":
            stats.draft += 1;
            break;
          case "pending_review":
            stats.pendingReview += 1;
            break;
          case "published":
            stats.published += 1;
            break;
          case "paused":
            stats.paused += 1;
            break;
          case "closed":
            stats.closed += 1;
            break;
          case "expired":
            stats.expired += 1;
            break;
          case "rejected":
            stats.rejected += 1;
            break;
          case "removed":
            stats.removed += 1;
            break;
        }

        const urgencia = normalizeUrgencia(row.urgencia);
        if (urgencia === "urgente" || urgencia === "extrema") {
          stats.urgentes += 1;
        }

        if (normalizeHighlightType(row.highlight_type) !== "none") {
          stats.destaques += 1;
        }

        const contrato = normalizeContrato(row.contrato);
        stats.byContrato[contrato] = (stats.byContrato[contrato] ?? 0) + 1;

        const modalidade = normalizeModalidade(row.modalidade);
        stats.byModalidade[modalidade] = (stats.byModalidade[modalidade] ?? 0) + 1;

        const nivel = normalizeNivel(row.nivel);
        stats.byNivel[nivel] = (stats.byNivel[nivel] ?? 0) + 1;
      }

      return stats;
    } catch (error) {
      logger.error("AdminVagasService.getStats", error as Error);
      throw error;
    }
  }

  static async getAllVagas(params: GetVagasParams = {}) {
    try {
      const {
        page = 1,
        limit = 20,
        search,
        contrato,
        modalidade,
        nivel,
        status,
        urgente,
        destaque,
      } = params;

      // Paginacao/filtros fora do dominio nao montam consulta
      // quebrada nem lista vazia disfarcada de "nenhuma vaga":
      // range negativo/NaN, limite acima do teto do PostgREST
      // (truncamento silencioso) e filtro nao-canonico (alias
      // legado no eq nunca casa com o valor gravado) lancam
      // sem consultar.
      if (!Number.isInteger(page) || page < 1) {
        throw new Error("AdminVagasService.getAllVagas: pagina invalida");
      }
      if (!Number.isInteger(limit) || limit < 1 || limit > 1000) {
        throw new Error("AdminVagasService.getAllVagas: limite invalido");
      }
      if (contrato !== undefined && normalizeVagaContrato(contrato) !== contrato) {
        throw new Error("AdminVagasService.getAllVagas: contrato invalido");
      }
      if (modalidade !== undefined && normalizeVagaModalidade(modalidade) !== modalidade) {
        throw new Error("AdminVagasService.getAllVagas: modalidade invalida");
      }
      if (nivel !== undefined && normalizeVagaNivel(nivel) !== nivel) {
        throw new Error("AdminVagasService.getAllVagas: nivel invalido");
      }
      if (status !== undefined && normalizeVagaStatus(status) !== status) {
        throw new Error("AdminVagasService.getAllVagas: status invalido");
      }
      if (urgente !== undefined && typeof urgente !== "boolean") {
        throw new Error("AdminVagasService.getAllVagas: urgente invalido");
      }
      if (destaque !== undefined && typeof destaque !== "boolean") {
        throw new Error("AdminVagasService.getAllVagas: destaque invalido");
      }

      let query = db.from<VagaRow>("vagas").select(vagaSelect, { count: "exact" });

      if (search && search.trim().length > 0) {
        const searchFilter = buildSafeOrILikeFilter(["titulo", "empresa_nome", "descricao"], search);
        if (!searchFilter) {
          // Busca sem caractere pesquisavel (___/%%%/;--): sem
          // filtro, a lista inteira apareceria como resultado
          // da busca, com acoes sobre vagas fora do termo.
          // Vazio honesto, sem consultar.
          return { data: [], count: 0, page, limit, totalPages: 0 };
        }
        query = query.or(searchFilter);
      }

      if (contrato) query = query.eq("contrato", contrato);
      if (modalidade) query = query.eq("modalidade", modalidade);
      if (nivel) query = query.eq("nivel", nivel);
      if (status) query = query.eq("status", status);

      if (urgente !== undefined) {
        query = urgente
          ? query.in("urgencia", ["urgente", "extrema"])
          : query.eq("urgencia", "normal");
      }

      if (destaque !== undefined) {
        query = destaque
          ? query.neq("highlight_type", "none")
          : query.eq("highlight_type", "none");
      }

      if (
        !Number.isInteger(page) || page < 1 ||
        !Number.isInteger(limit) || limit < 1
      ) {
        throw new Error("AdminVagasService.getAllVagas: pagina/limite invalidos");
      }
      const from = (page - 1) * limit;
      const to = from + limit - 1;

      // Desempate por id: sem ele, vagas com o mesmo created_at
      // podem repetir/sumir entre paginas.
      const { data, error, count } = await query
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to);

      if (error) throw error;
      // Resposta sem linhas/count exato nao e "nenhuma vaga"/
      // "Total: 0" com linhas na tela — e falha de leitura.
      if (!Array.isArray(data)) {
        throw new Error("AdminVagasService.getAllVagas: resposta sem linhas");
      }
      if (
        typeof count !== "number" ||
        !Number.isInteger(count) ||
        count < 0 ||
        (data.length > 0 && count < from + data.length)
      ) {
        throw new Error("AdminVagasService.getAllVagas: count exato ausente ou invalido");
      }

      return {
        data: data.map(mapRowToAdminVaga),
        count,
        page,
        limit,
        totalPages: Math.ceil(count / limit),
      };
    } catch (error) {
      logger.error("AdminVagasService.getAllVagas", error as Error, params);
      throw error;
    }
  }

  static async updateStatus(vagaId: string, status: VagaStatus): Promise<boolean> {
    try {
      // Portao de escrita (onda 23): status fora do ENUM vigente
      // nao grava — a recusa cai no catch e vira false logado,
      // nunca o erro cru do banco pra tela.
      assertValidVagaStatus(status);
      const updatePayload: Partial<VagaUpdateRow> = {
        status,
        updated_at: new Date().toISOString(),
      };

      if (status === "published") {
        updatePayload.published_at = new Date().toISOString();
      }

      if (status === "closed" || status === "removed") {
        updatePayload.closed_at = new Date().toISOString();
      }

      // Sem .select(), RLS filtrando a linha devolve error=null e nada muda —
      // sucesso falso, e ainda distribuiria vaga nao publicada.
      const { data, error } = await db
        .from<VagaRow>("vagas")
        .update(updatePayload)
        .eq("id", vagaId)
        .select("id");

      if (error) throw error;
      if (!Array.isArray(data) || data.length === 0)
        throw new Error("Vaga nao encontrada ou sem permissao para alterar o status.");

      if (status === "published") {
        await this.distributePublishedVaga(vagaId);
      }

      return true;
    } catch (error) {
      logger.error("AdminVagasService.updateStatus", error as Error, { vagaId, status });
      return false;
    }
  }

  static async publicarVaga(vagaId: string): Promise<boolean> {
    return this.updateStatus(vagaId, "published");
  }

  static async rejeitarVaga(vagaId: string): Promise<boolean> {
    return this.updateStatus(vagaId, "rejected");
  }

  static async ativarVaga(vagaId: string): Promise<boolean> {
    return this.publicarVaga(vagaId);
  }

  static async pausarVaga(vagaId: string): Promise<boolean> {
    return this.updateStatus(vagaId, "paused");
  }

  static async encerrarVaga(vagaId: string): Promise<boolean> {
    return this.updateStatus(vagaId, "closed");
  }

  static async renovarVaga(vagaId: string, days = 30): Promise<boolean> {
    try {
      // Dias invalidos (<=0/NaN/fracao) gravariam expires_at no
      // passado/Invalid Date com status published: renovacao que
      // nasce expirada fingindo sucesso (onda 292B).
      if (!Number.isInteger(days) || days <= 0) {
        throw new Error("Periodo de renovacao da vaga e invalido.");
      }
      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + days);

      const patch: Partial<VagaUpdateRow> = {
        status: "published",
        expires_at: expiresAt.toISOString(),
        updated_at: new Date().toISOString(),
      };

      const { data, error } = await db
        .from<VagaRow>("vagas")
        .update(patch)
        .eq("id", vagaId)
        .select("id");

      if (error) throw error;
      if (!Array.isArray(data) || data.length === 0)
        throw new Error("Vaga nao encontrada ou sem permissao para renovar a vaga.");

      await this.distributePublishedVaga(vagaId);
      return true;
    } catch (error) {
      logger.error("AdminVagasService.renovarVaga", error as Error, { vagaId, days });
      return false;
    }
  }

  static async marcarPreenchida(vagaId: string): Promise<boolean> {
    return this.updateStatus(vagaId, "closed");
  }

  static async toggleDestaque(vagaId: string, destaque: boolean): Promise<boolean> {
    try {
      const patch: Partial<VagaUpdateRow> = {
        highlight_type: destaque ? "premium" : "none",
        updated_at: new Date().toISOString(),
      };

      const { data, error } = await db
        .from<VagaRow>("vagas")
        .update(patch)
        .eq("id", vagaId)
        .select("id");

      if (error) throw error;
      if (!Array.isArray(data) || data.length === 0)
        throw new Error("Vaga nao encontrada ou sem permissao para alterar o destaque de a vaga.");
      return true;
    } catch (error) {
      logger.error("AdminVagasService.toggleDestaque", error as Error, { vagaId, destaque });
      return false;
    }
  }

  static async toggleUrgencia(vagaId: string, urgente: boolean): Promise<boolean> {
    try {
      const patch: Partial<VagaUpdateRow> = {
        urgencia: urgente ? "urgente" : "normal",
        updated_at: new Date().toISOString(),
      };

      const { data, error } = await db
        .from<VagaRow>("vagas")
        .update(patch)
        .eq("id", vagaId)
        .select("id");

      if (error) throw error;
      if (!Array.isArray(data) || data.length === 0)
        throw new Error("Vaga nao encontrada ou sem permissao para alterar a urgencia de a vaga.");
      return true;
    } catch (error) {
      logger.error("AdminVagasService.toggleUrgencia", error as Error, { vagaId, urgente });
      return false;
    }
  }

  static async deleteVaga(vagaId: string): Promise<boolean> {
    return this.updateStatus(vagaId, "removed");
  }

  static async getVagasExpirando(days = 7): Promise<AdminVaga[]> {
    try {
      if (!Number.isInteger(days) || days <= 0) {
        throw new Error("Janela de vagas expirando e invalida.");
      }
      const now = new Date();
      const endDate = new Date();
      endDate.setDate(endDate.getDate() + days);

      const rows = await fetchAllVagaRows<VagaRow>(() =>
        db.from<VagaRow>("vagas").select(vagaSelect)
          .eq("status", "published")
          .not("expires_at", "is", null)
          .gte("expires_at", now.toISOString())
          .lte("expires_at", endDate.toISOString())
          .order("expires_at", { ascending: true })
          .order("id", { ascending: true }),
      );

      // Erro != vazio (onda 292B): [] so quando a leitura provou
      // que nada vence na janela; falha lanca pra aba mostrar
      // erro com retry, nao "nenhuma vaga expirando".
      if (!rows) {
        throw new Error("AdminVagasService.getVagasExpirando: falha ao ler as vagas");
      }
      return rows.map(mapRowToAdminVaga);
    } catch (error) {
      logger.error("AdminVagasService.getVagasExpirando", error as Error, { days });
      throw error;
    }
  }

  private static async distributePublishedVaga(vagaId: string): Promise<void> {
    try {
      await VagaPublicationDistributionService.distributePublishedVaga(vagaId);
    } catch (error) {
      logger.error("AdminVagasService.distributePublishedVaga", error as Error, { vagaId });
    }
  }
}

export const adminVagasService = AdminVagasService;
