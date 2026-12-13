import { extractErrorMessage } from "@/shared/utils/friendlyError";
/**
 * BUSINESS MUTATIONS - lifecycle owner de empresas.
 *
 * Escritas do agregado Business passam pelo profile-rpc. Address permanece um
 * agregado separado, protegido por owner_user_id/RLS. NetworkService continua
 * sendo a única autoridade para brand hubs e filiais.
 */
import { logger } from "@/shared/utils/logger";
import { supabase } from "@/integrations/supabase";
import { PublicViewTrackingService } from "@/core/analytics/services/PublicViewTrackingService";
import { PublicIdentityService } from "@/core/public-identity";
import {
  evaluateBusinessSlugSafety,
  isBusinessSlugSafetyBypassAllowed,
} from "@/core/public-identity/domain/businessSlugSafety";
import { AddressService } from "@/core/address/services/AddressService";
import type { CreateAddressInput } from "@/core/address/types";
import {
  createBusinessSchema,
  updateBusinessSchema,
} from "@/shared/schemas/business/businessSchemas";
import {
  sanitizeString,
  sanitizeUrl,
  sanitizeEmail,
  sanitizePhone,
} from "@/shared/utils/sanitization";
import { isValidBusinessId } from "./validators";
import { mapProductRecordToProduct, toBusinessData } from "./business.mappers";
import { BusinessUrlService } from "./BusinessUrlService";
import { getBusinessById } from "./business.queries";
import {
  resolveBusinessAddressForPersistence,
  type BusinessAddressResolution,
} from "./business.address-resolution";
import { normalizeMediaAssetReference } from "@/core/media/references/mediaAssetReference";
import { EntityContactService } from "@/core/contact";
import { SessionService } from "@/core/session/services/SessionService";
import { ProfileRpcService } from "@/core/profiles/services/ProfileRpcService";
import { BusinessBrokerOutcomeUnknownError } from "./BusinessBrokerOutcomeUnknownError";
import {
  birthProvenanceSources,
  buildProvenanceCapturePayload,
  provenanceVerdict,
  type DataSource,
  type ProvenanceVerdict,
} from "../dataProvenance";
import { BusinessProvenanceService } from "./BusinessProvenanceService";
import type {
  CreateBusinessInput,
  CreateProductInput,
  Product,
  ProductRecord,
  UpdateBusinessInput,
} from "../types";

interface BusinessBrokerResult {
  success: boolean;
  data?: {
    profile_id: string;
    business_data_id: string;
    slug?: string | null;
    status?: string | null;
  };
  error?: string;
}

const STRUCTURAL_FIELDS = [
  "business_role",
  "parent_business_id",
  "is_headquarters",
  "unit_name",
] as const;

function getDayIndex(day: string): number | undefined {
  switch (day) {
    case "domingo": return 0;
    case "segunda": return 1;
    case "terca": return 2;
    case "quarta": return 3;
    case "quinta": return 4;
    case "sexta": return 5;
    case "sabado": return 6;
    default: return undefined;
  }
}

function sanitizeOptionalText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const sanitized = sanitizeString(value);
  return sanitized || undefined;
}

function sanitizeOptionalUrlValue(value: unknown): string | undefined {
  return typeof value === "string" ? sanitizeUrl(value) : undefined;
}

function sanitizeOptionalEmailValue(value: unknown): string | undefined {
  return typeof value === "string" ? sanitizeEmail(value) : undefined;
}

function sanitizeOptionalPhoneValue(value: unknown): string | undefined {
  return typeof value === "string" ? sanitizePhone(value) : undefined;
}

function sanitizeOptionalStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value
    .map((item) => sanitizeString(typeof item === "string" ? item : ""))
    .filter(Boolean);
}

function sanitizeAndValidateInput(
  input: CreateBusinessInput | UpdateBusinessInput,
  isUpdate = false,
): CreateBusinessInput | UpdateBusinessInput {
  const foundedYearRaw = (input as Record<string, unknown>).founded_year;
  const foundedYear =
    typeof foundedYearRaw === "number"
      ? foundedYearRaw
      : typeof foundedYearRaw === "string" && foundedYearRaw.trim()
        ? Number(foundedYearRaw)
        : undefined;

  const sanitized: Record<string, unknown> = {
    name: sanitizeOptionalText(input.name),
    legal_name: sanitizeOptionalText(input.legal_name),
    cnpj: sanitizeOptionalText(input.cnpj),
    company_type: input.company_type,
    industry: sanitizeOptionalText(input.industry),
    employee_count: input.employee_count,
    founded_year: foundedYear,
    description: sanitizeOptionalText(input.description),
    category: sanitizeOptionalText(input.category),
    subcategoria: sanitizeOptionalText(input.subcategoria),
    slug: sanitizeOptionalText(input.slug),
    phone: sanitizeOptionalPhoneValue(input.phone),
    whatsapp: sanitizeOptionalPhoneValue(input.whatsapp),
    email: sanitizeOptionalEmailValue(input.email),
    website: sanitizeOptionalUrlValue(input.website),
    instagram: sanitizeOptionalText(input.instagram),
    facebook: sanitizeOptionalText(input.facebook),
    address_id: sanitizeOptionalText(input.address_id),
    location_id: sanitizeOptionalText(input.location_id),
    city: sanitizeOptionalText(input.city),
    state: sanitizeOptionalText(input.state),
    postal_code: sanitizeOptionalText(input.postal_code),
    address_street: sanitizeOptionalText(input.address_street),
    address_number: sanitizeOptionalText(input.address_number),
    address_complement: sanitizeOptionalText(input.address_complement),
    address: sanitizeOptionalText(input.address),
    neighborhood: sanitizeOptionalText(input.neighborhood),
    cep: sanitizeOptionalText(input.cep),
    latitude: input.latitude,
    longitude: input.longitude,
    business_role: input.business_role,
    parent_business_id: sanitizeOptionalText(input.parent_business_id),
    is_headquarters: input.is_headquarters,
    unit_name: sanitizeOptionalText(input.unit_name),
    horario_funcionamento: input.horario_funcionamento,
    formas_pagamento: sanitizeOptionalStringArray(input.formas_pagamento),
    especialidades: sanitizeOptionalStringArray(input.especialidades),
    facilidades: sanitizeOptionalStringArray(input.facilidades),
    modos_atendimento: sanitizeOptionalStringArray(input.modos_atendimento),
    tem_delivery: input.tem_delivery,
    aceita_cartao: input.aceita_cartao,
    aceita_pix: input.aceita_pix,
    can_post_vagas: input.can_post_vagas,
    logo_url: normalizeMediaAssetReference(input.logo_url, "business_logo"),
    banner_url: normalizeMediaAssetReference(input.banner_url, "business_banner"),
    status: input.status,
  };

  const schema = isUpdate ? updateBusinessSchema : createBusinessSchema;
  const validation = schema.safeParse(sanitized);
  if (!validation.success) {
    const errors = validation.error.errors
      .map((error) => `${error.path.join(".")}: ${error.message}`)
      .join(", ");
    throw new Error(`Dados invalidos: ${errors}`);
  }
  return validation.data;
}

function assertGeneralLifecycleStructure(
  input: CreateBusinessInput | UpdateBusinessInput,
  isUpdate: boolean,
): void {
  if (isUpdate) {
    const structuralField = STRUCTURAL_FIELDS.find((field) =>
      Object.prototype.hasOwnProperty.call(input, field),
    );
    if (structuralField) {
      throw new Error(
        `Campo estrutural ${structuralField} pertence ao NetworkService`,
      );
    }
    return;
  }

  if (input.business_role !== undefined && input.business_role !== "standalone") {
    throw new Error("Brand hubs e filiais devem ser criados pelo NetworkService");
  }

  if (
    input.parent_business_id != null ||
    input.is_headquarters === true ||
    input.unit_name !== undefined
  ) {
    throw new Error("Estrutura de rede deve ser criada pelo NetworkService");
  }
}

async function prepareAddressMutation(
  input: CreateBusinessInput | UpdateBusinessInput,
  existingAddressId: string | null | undefined,
  resolution: BusinessAddressResolution | null,
): Promise<{
  addressId?: string;
  addressPatch?: Omit<CreateAddressInput, "owner_user_id">;
}> {
  if (input.address_id !== undefined) {
    return { addressId: input.address_id ?? undefined };
  }

  if (!resolution) {
    return { addressId: existingAddressId ?? undefined };
  }

  const payload: Omit<CreateAddressInput, "owner_user_id"> = {
    location_id: resolution.locationId,
    postal_code: resolution.postalCode,
    street: resolution.street,
    number: resolution.number,
    complement: resolution.complement,
    address_type: "exact",
    ...(resolution.latitude !== undefined
      ? { latitude: resolution.latitude }
      : {}),
    ...(resolution.longitude !== undefined
      ? { longitude: resolution.longitude }
      : {}),
    ...(resolution.precision !== undefined
      ? { precision: resolution.precision }
      : {}),
    ...(resolution.geocodingSource !== undefined
      ? { geocoding_source: resolution.geocodingSource }
      : {}),
    ...(resolution.geocodingConfidence !== undefined
      ? { geocoding_confidence: resolution.geocodingConfidence }
      : {}),
    ...(resolution.geocodedAt !== undefined
      ? { geocoded_at: resolution.geocodedAt }
      : {}),
  };

  // Physical address changes are represented as an Address patch, but the
  // browser never persists that row. The profile-rpc creates the Address and
  // switches the Business reference inside the same PostgreSQL transaction.
  let retainedGeocoding: Pick<
    CreateAddressInput,
    | "latitude"
    | "longitude"
    | "precision"
    | "geocoding_source"
    | "geocoding_confidence"
    | "geocoded_at"
  > = {};
  if (existingAddressId && resolution.latitude === undefined) {
    const previous = await new AddressService().getAddressById(existingAddressId);
    if (!previous) {
      throw new Error("Endereco atual nao encontrado para gerar uma nova versao");
    }
    if (
      previous.location_id !== resolution.locationId ||
      previous.street?.trim().toLocaleLowerCase("pt-BR") !==
        resolution.street.trim().toLocaleLowerCase("pt-BR") ||
      (previous.number ?? null) !== resolution.number
    ) {
      throw new Error("Endereco alterado precisa de nova verificacao de geolocalizacao");
    }
    if (
      typeof previous.latitude === "number" && Number.isFinite(previous.latitude) &&
      typeof previous.longitude === "number" && Number.isFinite(previous.longitude)
    ) {
      retainedGeocoding = {
        latitude: previous.latitude,
        longitude: previous.longitude,
        precision: previous.precision,
        geocoding_source: previous.geocoding_source,
        geocoding_confidence: previous.geocoding_confidence,
        geocoded_at: previous.geocoded_at,
      };
    }
  }

  return {
    addressPatch: {
      ...payload,
      ...retainedGeocoding,
    },
  };
}

function toBusinessHoursRows(hours: unknown): Array<{
  day_of_week: number;
  opens_at: string;
  closes_at: string;
  is_closed: boolean;
}> {
  if (!hours || typeof hours !== "object") return [];

  return Object.entries(
    hours as Record<string, { open?: string; close?: string; closed?: boolean }>,
  )
    .map(([day, value]) => {
      const dayOfWeek = getDayIndex(day.toLowerCase());
      if (dayOfWeek === undefined) return null;
      return {
        day_of_week: dayOfWeek,
        opens_at: value.closed ? "00:00" : value.open || "00:00",
        closes_at: value.closed ? "00:00" : value.close || "00:00",
        is_closed: Boolean(value.closed),
      };
    })
    .filter(
      (
        value,
      ): value is {
        day_of_week: number;
        opens_at: string;
        closes_at: string;
        is_closed: boolean;
      } => Boolean(value),
    );
}

function buildBusinessBrokerPatch(
  input: CreateBusinessInput | UpdateBusinessInput,
  addressId?: string,
  slug?: string,
  create = false,
): Record<string, unknown> {
  const mapped = toBusinessData({
    ...input,
    ...(addressId !== undefined ? { address_id: addressId } : {}),
    ...(slug !== undefined ? { slug } : {}),
  });

  const patch = { ...mapped } as Record<string, unknown>;
  delete patch.opening_hours;
  delete patch.business_hours;
  delete patch.business_role;
  delete patch.parent_business_id;
  delete patch.is_headquarters;
  delete patch.unit_name;

  if (create) {
    patch.business_name = input.name;
    patch.slug = slug;
    patch.status = input.status ?? "active";
  }

  return Object.fromEntries(
    Object.entries(patch).filter(([, value]) => value !== undefined),
  );
}

function buildContactChannels(
  input: CreateBusinessInput | UpdateBusinessInput,
): Array<Record<string, unknown>> {
  return EntityContactService.buildPatch(input).map((channel) => ({
    channelType: channel.channelType,
    value: channel.value,
    visibility: channel.visibility,
  }));
}

export interface BusinessCreationReceipt {
  profile_id: string;
  business_data_id: string | null;
  /**
   * Fonte de nascimento: `gravada` com veredito, `pendente` quando a
   * empresa criou mas a gravação da fonte falhou (recaptura resolve, sem
   * fingir), `sem-fonte` quando não havia link nem fonte explícita.
   */
  provenance: {
    status: "gravada" | "pendente" | "sem-fonte";
    verdict: ProvenanceVerdict;
    recorded: number;
  };
}

/**
 * Fontes do nascimento: explícitas da captação + links oficiais que o dono
 * declarou no cadastro. Explícita inválida recusa ANTES do broker — cadastro
 * não nasce com fonte quebrada silenciosa.
 */
function resolveBirthSources(input: CreateBusinessInput): DataSource[] {
  const explicit = input.provenance_sources ?? [];
  const payload = buildProvenanceCapturePayload(explicit);
  if (explicit.length > 0 && payload.length === 0) {
    throw new Error(
      "Fonte de captacao invalida: confira URL https, metodo e data de captura.",
    );
  }
  const birth = birthProvenanceSources({
    website: input.website,
    instagram: input.instagram,
    facebook: input.facebook,
  });
  const merged = buildProvenanceCapturePayload([...payload, ...birth]);
  return merged.map(({ source_kind: _kind, ...source }) => source);
}

async function recordBirthProvenance(
  profileId: string,
  sources: DataSource[],
): Promise<BusinessCreationReceipt["provenance"]> {
  if (sources.length === 0) {
    return { status: "sem-fonte", verdict: "sem-fonte", recorded: 0 };
  }
  try {
    const result = await BusinessProvenanceService.recordCaptureSources(
      profileId,
      sources,
    );
    return {
      status: "gravada",
      verdict: result.verdict,
      recorded: result.recorded,
    };
  } catch (error) {
    // Empresa já criada: não desfaz nem finge fonte gravada. Fica pendente
    // e a fila de recaptura cobra a fonte.
    logger.error("[business.mutations] birth provenance pending", {
      profileId,
      message: error instanceof Error ? error.message : String(error),
    });
    return {
      status: "pendente",
      verdict: provenanceVerdict({ sources }),
      recorded: 0,
    };
  }
}

interface BusinessOperationReceipt {
  found: boolean;
  status?: "pending" | "committed" | "rejected";
  result?: BusinessBrokerResult | null;
}

const BUSINESS_OPERATION_RECONCILIATION_DELAYS_MS = [0, 250, 750] as const;

async function reconcileBusinessOperation(
  operationId: string,
): Promise<BusinessBrokerResult | null> {
  let lastError: unknown = null;

  for (const delayMs of BUSINESS_OPERATION_RECONCILIATION_DELAYS_MS) {
    if (delayMs > 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, delayMs));
    }

    try {
      const receipt =
        await ProfileRpcService.getBusinessOperation<BusinessOperationReceipt>(
          operationId,
        );
      if (
        receipt?.found &&
        (receipt.status === "committed" || receipt.status === "rejected")
      ) {
        return receipt.result ?? null;
      }
    } catch (error) {
      lastError = error;
      logger.warn("[business.mutations] operation reconciliation read failed", {
        operationId,
        message: extractErrorMessage(error),
      });
    }
  }

  if (lastError) {
    logger.error("[business.mutations] operation reconciliation exhausted", {
      operationId,
      message:
        extractErrorMessage(lastError),
    });
  }

  return null;
}

export async function createBusiness(
  input: CreateBusinessInput,
): Promise<BusinessCreationReceipt> {
  let operationId: string | undefined;
  let brokerDispatched = false;
  let birthSources: DataSource[] = [];

  try {
    const user = await SessionService.getCurrentUser();
    if (!user) {
      throw new Error("Autenticacao obrigatoria para criar empresa");
    }

    assertGeneralLifecycleStructure(input, false);
    const validatedInput = sanitizeAndValidateInput(
      input,
      false,
    ) as CreateBusinessInput;
    birthSources = resolveBirthSources({
      ...validatedInput,
      provenance_sources: input.provenance_sources,
    });

    let slug = validatedInput.slug;
    if (slug) {
      if (!isBusinessSlugSafetyBypassAllowed({ isVerifiedOfficial: false })) {
        const slugSafety = evaluateBusinessSlugSafety({
          businessName: validatedInput.name,
          slug,
        });
        if (slugSafety.status === "review") {
          throw new Error(
            "O link publico esta muito diferente do nome do negocio. Ajuste para manter autenticidade.",
          );
        }
      }

      const availability = await PublicIdentityService.checkAvailability({
        identifier: slug,
        entityType: "business",
      });
      if (availability.status !== "available") {
        throw new Error(
          availability.message ||
            `Slug "${slug}" nao esta disponivel.` +
              (availability.suggestion
                ? ` Sugestao: ${availability.suggestion}`
                : ""),
        );
      }
    } else {
      slug = await BusinessUrlService.generateUniqueSlug(validatedInput.name);
    }

    const addressResolution =
      await resolveBusinessAddressForPersistence(validatedInput);
    const address = await prepareAddressMutation(
      validatedInput,
      undefined,
      addressResolution,
    );

    const businessPatch = buildBusinessBrokerPatch(
      validatedInput,
      address.addressId,
      slug,
      true,
    );
    const contactChannels = buildContactChannels(validatedInput);
    const businessHours =
      validatedInput.horario_funcionamento !== undefined
        ? toBusinessHoursRows(validatedInput.horario_funcionamento)
        : null;

    operationId = crypto.randomUUID();
    brokerDispatched = true;
    const result = await ProfileRpcService.createBusiness<BusinessBrokerResult>({
      operationId,
      businessPatch,
      addressPatch: address.addressPatch ?? null,
      contactChannels,
      businessHours,
    });

    if (!result.success) {
      brokerDispatched = false;
      throw new Error(result.error || "Broker rejeitou a criacao da empresa");
    }
    if (!result.data?.profile_id) {
      throw new Error("Broker nao retornou a empresa criada");
    }

    return {
      profile_id: result.data.profile_id,
      business_data_id: result.data.business_data_id ?? null,
      provenance: await recordBirthProvenance(
        result.data.profile_id,
        birthSources,
      ),
    };
  } catch (error) {
    if (brokerDispatched && operationId) {
      const reconciled = await reconcileBusinessOperation(operationId);
      if (reconciled?.success && reconciled.data?.profile_id) {
        return {
          profile_id: reconciled.data.profile_id,
          business_data_id: reconciled.data.business_data_id ?? null,
          provenance: await recordBirthProvenance(
            reconciled.data.profile_id,
            birthSources,
          ),
        };
      }
      if (reconciled && !reconciled.success) {
        throw new Error(
          `Erro ao criar empresa: ${reconciled.error || "Broker rejeitou a criacao da empresa"}`,
        );
      }

      logger.error("[business.mutations] broker outcome unconfirmed", {
        operation: "create",
        operationId,
        message: extractErrorMessage(error),
      });
      throw new BusinessBrokerOutcomeUnknownError("create", operationId);
    }

    const message = extractErrorMessage(error);
    throw new Error(`Erro ao criar empresa: ${message}`);
  }
}

/**
 * Broker-confirmed update. The complete Business read model is intentionally
 * fetched by queries, never as a required second step after the commit.
 */
export interface BusinessUpdateReceipt {
  profile_id: string;
}

export async function updateBusiness(
  id: string,
  input: UpdateBusinessInput,
): Promise<BusinessUpdateReceipt> {
  let operationId: string | undefined;
  let brokerDispatched = false;

  try {
    const user = await SessionService.getCurrentUser();
    if (!user) {
      throw new Error("Autenticacao obrigatoria para atualizar empresa");
    }

    assertGeneralLifecycleStructure(input, true);
    const validatedInput = sanitizeAndValidateInput(
      input,
      true,
    ) as UpdateBusinessInput;

    const currentBusiness = await getBusinessById(id);
    const slugChanged =
      validatedInput.slug !== undefined &&
      currentBusiness.slug !== validatedInput.slug;

    if (slugChanged) {
      if (
        !isBusinessSlugSafetyBypassAllowed({
          isVerifiedOfficial: Boolean(currentBusiness.is_verified),
        })
      ) {
        const slugSafety = evaluateBusinessSlugSafety({
          businessName: validatedInput.name ?? currentBusiness.name,
          slug: validatedInput.slug,
        });
        if (slugSafety.status === "review") {
          throw new Error(
            "O link publico esta muito diferente do nome do negocio. Ajuste para manter autenticidade.",
          );
        }
      }

      const cooldown = await PublicIdentityService.canChangeIdentifier({
        entityType: "business",
        entityId: id,
      });
      if (!cooldown.canChange) {
        throw new Error(
          `Nao e possivel alterar o slug da empresa agora. Aguarde ${cooldown.daysRemaining || 0} dia(s).`,
        );
      }

      const availability = await PublicIdentityService.checkAvailability({
        identifier: validatedInput.slug,
        entityType: "business",
        excludeEntityId: id,
      });
      if (availability.status !== "available") {
        throw new Error(
          availability.message ||
            `Slug "${validatedInput.slug}" nao esta disponivel.` +
              (availability.suggestion
                ? ` Sugestao: ${availability.suggestion}`
                : ""),
        );
      }
    }

    const addressResolution =
      await resolveBusinessAddressForPersistence(
        validatedInput,
        currentBusiness,
      );
    const address = await prepareAddressMutation(
      validatedInput,
      currentBusiness.address_id,
      addressResolution,
    );

    const addressTouched =
      validatedInput.address_id !== undefined ||
      address.addressPatch !== undefined;
    const businessPatch = buildBusinessBrokerPatch(
      validatedInput,
      addressTouched ? address.addressId : undefined,
      slugChanged ? validatedInput.slug : undefined,
      false,
    );
    if (
      validatedInput.location_id !== undefined &&
      businessPatch.location_id === undefined
    ) {
      businessPatch.location_id = validatedInput.location_id;
    }

    const contactPatch = buildContactChannels(validatedInput);
    const businessHours =
      validatedInput.horario_funcionamento !== undefined
        ? toBusinessHoursRows(validatedInput.horario_funcionamento)
        : null;

    operationId = crypto.randomUUID();
    brokerDispatched = true;
    const result = await ProfileRpcService.updateBusiness<BusinessBrokerResult>(
      id,
      {
        operationId,
        businessPatch,
        addressPatch: address.addressPatch ?? null,
        contactChannels: contactPatch.length > 0 ? contactPatch : null,
        businessHours,
      },
    );

    if (!result.success) {
      brokerDispatched = false;
      throw new Error(result.error || "Broker rejeitou atualizacao da empresa");
    }
    if (result.data?.profile_id !== id) {
      throw new Error("Broker nao retornou recibo valido da empresa atualizada");
    }

    return { profile_id: id };
  } catch (error) {
    if (brokerDispatched && operationId) {
      const reconciled = await reconcileBusinessOperation(operationId);
      if (reconciled?.success && reconciled.data?.profile_id === id) {
        return { profile_id: id };
      }
      if (reconciled && !reconciled.success) {
        throw new Error(
          `Erro ao atualizar empresa: ${reconciled.error || "Broker rejeitou atualizacao da empresa"}`,
        );
      }

      logger.error("[business.mutations] broker outcome unconfirmed", {
        operation: "update",
        operationId,
        message: extractErrorMessage(error),
      });
      throw new BusinessBrokerOutcomeUnknownError("update", operationId);
    }

    const message = extractErrorMessage(error);
    throw new Error(`Erro ao atualizar empresa: ${message}`);
  }
}

export async function deleteBusiness(id: string): Promise<void> {
  try {
    const result =
      await ProfileRpcService.deactivateBusiness<BusinessBrokerResult>(id);
    if (!result.success) {
      throw new Error(result.error || "Broker rejeitou exclusao da empresa");
    }
  } catch (error) {
    const message = extractErrorMessage(error);
    throw new Error(`Erro ao deletar empresa: ${message}`);
  }
}

export async function createProduct(
  businessId: string,
  productData: CreateProductInput,
): Promise<Product> {
  if (!isValidBusinessId(businessId)) {
    throw new Error("ID de empresa invalido");
  }

  try {
    const { data, error } = await supabase
      .from("business_products")
      .insert({
        profile_id: businessId,
        nome: productData.nome,
        descricao: productData.descricao || null,
        preco: productData.preco,
        preco_promocional: productData.preco_promocional ?? null,
        imagem: productData.imagem || null,
        categoria: productData.categoria || null,
        estoque: productData.estoque ?? 0,
        ativo: productData.ativo ?? true,
        destaque: productData.destaque ?? false,
        promocao: productData.promocao ?? false,
      })
      .select()
      .single();

    if (error) throw error;
    if (!data) throw new Error("Erro ao carregar produto criado");

    return mapProductRecordToProduct(data as ProductRecord);
  } catch (error) {
    const message = extractErrorMessage(error);
    throw new Error(`Erro ao criar produto: ${message}`);
  }
}

export async function incrementViews(businessId: string): Promise<void> {
  try {
    await PublicViewTrackingService.track("business", businessId);
  } catch (error) {
    logger.warn("Failed to increment views:", error);
  }
}
