/**
 * CriarEmpresaPage - fluxo alinhado ao SSOT de business
 */

import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { useForm } from "react-hook-form";
import { ArrowLeft, ImagePlus } from "lucide-react";
import {
  createBusinessSchema,
  createBusinessStep1Schema,
  createBusinessStep2Schema,
} from "@/shared/schemas/business/businessSchemas";
import { PublicIdentityService } from "@/core/public-identity";
import {
  evaluateBusinessSlugSafety,
  isBusinessSlugSafetyBypassAllowed,
} from "@/core/public-identity/domain/businessSlugSafety";
import { useBusinessCreateMultiProfile } from "@/modules/business/hooks/useBusinessCreateMultiProfile";
import { BusinessBrokerOutcomeUnknownError } from "@/core/business/services/BusinessBrokerOutcomeUnknownError";
import {
  birthProvenanceSources,
  explicitCaptureSource,
  provenanceVerdict,
  type ProvenanceMethod,
} from "@/core/business/dataProvenance";
import type { CreateBusinessInput, BusinessCategory } from "@/core/business/types";
import { BusinessHouse } from "@/core/business/components/BusinessHouse";
import { StepProgress } from "@/modules/business/components/StepProgress";
import { BasicInfoStep } from "@/modules/business/components/create/BasicInfoStep";
import { ContactLocationStep } from "@/modules/business/components/create/ContactLocationStep";
import { BusinessField } from "@/modules/business/components/BusinessField";
import { BusinessSlugSection } from "@/modules/business/components/identity/BusinessSlugSection";
import { useDocumentIdentity } from "@/core/community-feed/hooks/useDocumentIdentity";
import { WEEK_DAYS, WEEK_DAY_LABELS } from "@/core/business/constants/weekDays";
import { getScheduleError } from "@/core/business/utils/openingHoursPresentation";
import { getBusinessCategorySubject } from "@/shared/taxonomy/businessCategoryIdentity";
import { useMultiProfileContext } from "@/core/profiles/contexts/multi-profile-runtime-context";
import {
  getEligibleVerticals,
  getVerticalByCreateSlug,
  type VerticalKey,
} from "@/core/verticals/config";
import { businessManagementRoutes } from "@/core/business/utils/businessManagementRoutes";
import { EntityStatus } from "@/shared/types/enums";
import { getStateByNameOrCode } from "@/core/location/data/brazilianStates";
import { locationContextStore } from "@/core/location/stores/LocationContextStore";
import { TERRITORY_CONFIG } from "@/core/routing/config/territory";
import { getRecordValue } from "@/shared/utils/recordLookup";
import { getBusinessCategoryLabel } from "@/shared/taxonomy/businessCategories";
import { scrollBehavior } from "@/shared/components/motion/reducedMotion";
import "@/core/business/styles/businessWorkspace.css";
import "./CriarEmpresaPage.css";

interface SelectedLocationData {
  stateId: string;
  cityId: string;
  neighborhoodId: string;
  stateName: string;
  cityName: string;
  neighborhoodName: string;
}

interface TerritoryFallback {
  state: string;
  city: string;
  district: string;
}

const STEP_LABELS = [
  "Seu negócio",
  "Localização",
  "Contato e horário",
  "Fotos",
  "Revisar e publicar",
] as const;

const STEP1_FIELDS = [
  "name",
  "legal_name",
  "cnpj",
  "category",
  "subcategoria",
  "company_type",
  "employee_count",
  "founded_year",
  "industry",
  "description",
  "slug",
] as const;

const STEP2_FIELDS = [
  "phone",
  "whatsapp",
  "email",
  "location_id",
  "address_street",
  "postal_code",
  "horario_funcionamento",
  "modos_atendimento",
] as const;

function getEnabledVerticals(
  category: BusinessCategory,
  enabledVerticalKeys: ReadonlySet<VerticalKey>,
) {
  return getEligibleVerticals(category).filter((vertical) =>
    enabledVerticalKeys.has(vertical.key),
  );
}

interface CriarEmpresaPageProps {
  enabledVerticalKeys?: readonly VerticalKey[];
}

function getStepErrorMessages(
  errors: Record<string, string>,
  fields: readonly string[],
): string[] {
  const collected = fields
    .map((field) => getRecordValue(errors, field))
    .filter((message): message is string => Boolean(message));

  return Array.from(new Set(collected));
}

function focusFieldById(field?: string) {
  if (!field) return;

  const el = document.getElementById(field);
  if (!el) return;

  el.scrollIntoView({ behavior: scrollBehavior(), block: "center" });
  if (typeof (el as HTMLElement).focus === "function") {
    (el as HTMLElement).focus();
  }
}

function useObjectUrl(file: File | null) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setUrl(null);
      return;
    }

    const nextUrl = URL.createObjectURL(file);
    setUrl(nextUrl);
    return () => URL.revokeObjectURL(nextUrl);
  }, [file]);

  return url;
}

export default function CriarEmpresaPage({
  enabledVerticalKeys = [],
}: CriarEmpresaPageProps) {
  const navigate = useNavigate();
  const { verticalSlug } = useParams<{ verticalSlug?: string }>();
  const [searchParams] = useSearchParams();
  const { setModuleContext } = useMultiProfileContext();
  const [currentStep, setCurrentStep] = useState(1);
  const [slugManualMode, setSlugManualMode] = useState(false);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [locationData, setLocationData] = useState<SelectedLocationData | null>(null);
  const [step1Attempted, setStep1Attempted] = useState(false);
  const [pendingFocus, setPendingFocus] = useState<string | null>(null);
  const [sourceUrl, setSourceUrl] = useState("");
  const [sourceMethod, setSourceMethod] = useState<ProvenanceMethod>("site-oficial");
  const [sourceError, setSourceError] = useState<string | null>(null);

  const logoPreview = useObjectUrl(logoFile);
  const bannerPreview = useObjectUrl(bannerFile);
  const enabledVerticalKeySet = useMemo(
    () => new Set(enabledVerticalKeys),
    [enabledVerticalKeys],
  );
  const activeLocation = locationContextStore.getActiveLocation();
  const territoryLabel = searchParams.get("territory") || activeLocation?.full_name;
  const fallbackTerritory = useMemo<TerritoryFallback | null>(() => {
    const path = activeLocation?.geographic_path;
    if (!path) return null;

    const parts = path.replace(/^\//, "").split("/");
    if (parts.length < 4) return null;

    return {
      state: parts[1] || "",
      city: parts[2] || "",
      district: parts[3] || "",
    };
  }, [activeLocation?.geographic_path]);
  // Onde a pessoa está navegando; sem isso, a cidade de lançamento.
  const preferredStateName =
    getStateByNameOrCode(
      fallbackTerritory?.state || TERRITORY_CONFIG.launch.state,
    )?.name ?? null;
  const preferredCityName =
    fallbackTerritory?.city.replace(/-/g, " ") || TERRITORY_CONFIG.launch.name;

  const createVertical = useMemo(() => {
    const vertical = getVerticalByCreateSlug(
      verticalSlug ?? searchParams.get("vertical"),
    );
    return vertical && enabledVerticalKeySet.has(vertical.key) ? vertical : null;
  }, [enabledVerticalKeySet, searchParams, verticalSlug]);

  useEffect(() => {
    setModuleContext("business");
    return () => setModuleContext(null);
  }, [setModuleContext]);

  useEffect(() => {
    if (!pendingFocus) return;
    if (pendingFocus === "slug") {
      const advanced = document.querySelector<HTMLDetailsElement>(".bcr-advanced");
      advanced?.setAttribute("open", "");
      advanced?.scrollIntoView({ behavior: scrollBehavior(), block: "center" });
    }
    focusFieldById(pendingFocus);
    setPendingFocus(null);
  }, [currentStep, pendingFocus]);

  const { createBusinessAsync, isLoading: isCreating, isError, error } = useBusinessCreateMultiProfile({
    onSuccess: (result) => {
      const category = form.getValues("category");
      const eligibleVerticals = createVertical
        ? [createVertical]
        : getEnabledVerticals(category, enabledVerticalKeySet);

      if (eligibleVerticals.length > 0) {
        navigate(eligibleVerticals[0].setupRoute(result.profile_id));
        return;
      }

      navigate(businessManagementRoutes.overview(result.profile_id));
    },
  });

  const form = useForm<CreateBusinessInput>({
    defaultValues: {
      name: "",
      legal_name: "",
      cnpj: "",
      description: "",
      category: createVertical?.defaultCategory ?? ("" as BusinessCategory),
      subcategoria: "",
      industry: "",
      phone: "",
      whatsapp: "",
      email: "",
      website: "",
      instagram: "",
      facebook: "",
      neighborhood: "",
      city: "",
      state: "",
      location_id: searchParams.get("locationId") || undefined,
      address_street: "",
      address_number: "",
      address_complement: "",
      postal_code: "",
      horario_funcionamento: {},
      formas_pagamento: [],
      especialidades: [],
      facilidades: [],
      modos_atendimento: ["presencial"],
      status: EntityStatus.ACTIVE,
    },
  });

  const selectedCategory = form.watch("category");
  // Antes de escolher a categoria, o cadastro fica no azul da marca.
  const subject = selectedCategory ? getBusinessCategorySubject(selectedCategory) : "pergunta";
  useDocumentIdentity(subject);

  useEffect(() => {
    if (!createVertical) return;

    form.setValue("category", createVertical.defaultCategory, {
      shouldDirty: false,
    });
  }, [createVertical, form]);

  const getErrors = (): Record<string, string> => {
    const formErrors = form.formState.errors;

    return Object.fromEntries(
      Object.entries(formErrors).flatMap(([key, fieldError]) =>
        fieldError?.message ? [[key, fieldError.message as string]] : [],
      ),
    );
  };

  const handleNameChange = (value: string) => {
    form.setValue("name", value, { shouldDirty: true });
    form.clearErrors("name");

    if (!slugManualMode) {
      form.setValue("slug", PublicIdentityService.normalize(value, "business"), {
        shouldDirty: true,
      });
    }
  };

  const handleSlugChange = (value: string) => {
    form.setValue("slug", PublicIdentityService.normalize(value, "business"), { shouldDirty: true });
  };

  const handleResetSlugToAuto = () => {
    const currentName = form.getValues("name") || "";
    form.setValue("slug", PublicIdentityService.normalize(currentName, "business"), {
      shouldDirty: true,
    });
  };

  const handleLocationChange = (locationId: string | null, nextLocationData: SelectedLocationData | null) => {
    setLocationData(nextLocationData);
    form.setValue("location_id", locationId ?? undefined, { shouldDirty: true });
    form.setValue("city", nextLocationData?.cityName || "", { shouldDirty: true });
    form.setValue("state", nextLocationData?.stateName || "", { shouldDirty: true });
    form.setValue("neighborhood", nextLocationData?.neighborhoodName || "", { shouldDirty: true });
  };

  const setSchemaErrors = (issues: Array<{ path: Array<string | number>; message: string }>) => {
    issues.forEach((issue) => {
      const field = issue.path[0];
      if (typeof field !== "string") return;
      form.setError(field as keyof CreateBusinessInput, { message: issue.message });
    });
  };

  const getFirstInvalidStep = (field?: string) => {
    if (!field) return 1;
    if ((STEP1_FIELDS as readonly string[]).includes(field)) return 1;
    if (["location_id", "address_street", "address_number", "address_complement", "postal_code"].includes(field)) return 2;
    if ((STEP2_FIELDS as readonly string[]).includes(field)) return 3;
    return 5;
  };

  const handleNextStep1 = () => {
    setStep1Attempted(true);
    form.clearErrors(STEP1_FIELDS);

    const result = createBusinessStep1Schema.safeParse(form.getValues());

    if (!result.success) {
      setSchemaErrors(result.error.issues);
      focusFieldById(String(result.error.issues[0]?.path[0] ?? ""));
      return;
    }

    const parsed = result.data as CreateBusinessInput;
    if (
      slugManualMode &&
      parsed.slug &&
      !isBusinessSlugSafetyBypassAllowed({ isVerifiedOfficial: false })
    ) {
      const slugSafety = evaluateBusinessSlugSafety({
        businessName: parsed.name,
        slug: parsed.slug,
      });
      if (slugSafety.status === "review") {
        form.setError("slug", {
          message:
            "O link público está muito diferente do nome informado. Para segurança, ajuste o link ou use o modo automático.",
        });
        setPendingFocus("slug");
        return;
      }
    }

    form.clearErrors(["phone", "location_id", "address_street", "postal_code"]);
    setStep1Attempted(false);
    setCurrentStep(2);
    window.scrollTo({ top: 0, behavior: scrollBehavior() });
  };

  const step1ErrorMessages = [
    ...getStepErrorMessages(getErrors(), STEP1_FIELDS),
  ];

  const handleNextLocation = () => {
    if (!form.getValues("location_id") || !locationData) {
      form.setError("location_id", { message: "Selecione o território principal da empresa" });
      focusFieldById("location_id");
      return;
    }
    form.clearErrors("location_id");
    setCurrentStep(3);
    window.scrollTo({ top: 0, behavior: scrollBehavior() });
  };

  const handleNextStep2 = () => {
    form.clearErrors(STEP2_FIELDS);

    const result = createBusinessStep2Schema.safeParse(form.getValues());
    if (!result.success) {
      setSchemaErrors(result.error.issues);
      const firstInvalidField = String(result.error.issues[0]?.path[0] ?? "");
      setCurrentStep(getFirstInvalidStep(firstInvalidField));
      setPendingFocus(firstInvalidField);
      return;
    }

    const invalidDays = WEEK_DAYS.filter((day) =>
      getScheduleError(form.getValues("horario_funcionamento")?.[day]),
    );
    if (invalidDays.length > 0) {
      form.setError("horario_funcionamento", {
        message: `Revise o horário de ${invalidDays.map((day) => WEEK_DAY_LABELS[day]).join(", ")}.`,
      });
      return;
    }

    form.clearErrors(["phone", "location_id"]);
    setCurrentStep(4);
    window.scrollTo({ top: 0, behavior: scrollBehavior() });
  };

  const createSubmissionInFlightRef = useRef(false);
  const createdBusinessRef = useRef(false);
  const [creationOutcomeUncertain, setCreationOutcomeUncertain] = useState(false);

  const handleCreate = async () => {
    if (createSubmissionInFlightRef.current || createdBusinessRef.current) return;
    createSubmissionInFlightRef.current = true;
    try {
      form.clearErrors();

      const result = createBusinessSchema.safeParse(form.getValues());
      if (!result.success) {
        setSchemaErrors(result.error.issues);
        setStep1Attempted(true);
        const firstInvalidField = String(result.error.issues[0]?.path[0] ?? "");
        setCurrentStep(getFirstInvalidStep(firstInvalidField));
        setPendingFocus(firstInvalidField);
        return;
      }

      const explicit = explicitCaptureSource({ url: sourceUrl, method: sourceMethod });
      if (explicit.error) {
        setSourceError(explicit.error);
        setCurrentStep(5);
        setPendingFocus("provenance-source-url");
        return;
      }
      setSourceError(null);

      await createBusinessAsync({
        data: {
          ...(result.data as CreateBusinessInput),
          provenance_sources: explicit.source ? [explicit.source] : undefined,
        },
        logoFile,
        bannerFile,
      });
      createdBusinessRef.current = true;
    } catch (error) {
      if (error instanceof BusinessBrokerOutcomeUnknownError) {
        // Do not encourage an unsafe second create when the first may have committed.
        createdBusinessRef.current = true;
        setCreationOutcomeUncertain(true);
      }
      // Definite failures are surfaced by the hook and remain retryable.
    } finally {
      createSubmissionInFlightRef.current = false;
    }
  };

  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (currentStep === 1) handleNextStep1();
    else if (currentStep === 2) handleNextLocation();
    else if (currentStep === 3) handleNextStep2();
    else if (currentStep === 4) setCurrentStep(5);
    else if (!isCreating) void handleCreate();
  };

  const handleCancel = () => {
    navigate(businessManagementRoutes.list());
  };

  const provenanceMessage = (() => {
    const birth = birthProvenanceSources({
      website: form.watch("website"),
      instagram: form.watch("instagram"),
      facebook: form.watch("facebook"),
    });
    const explicit = explicitCaptureSource({ url: sourceUrl, method: sourceMethod });
    const verdict = provenanceVerdict({
      sources: [...birth, ...(explicit.source ? [explicit.source] : [])],
    });
    if (verdict === "verificado") return "Com esse link oficial, sua página já nasce com o selo de verificada.";
    if (verdict === "fonte-unica") return "Fonte anotada. O selo de verificada vem quando houver uma segunda confirmação.";
    return "Sem um link oficial, a página entra no ar sem o selo de verificada.";
  })();

  return (
    <div className="biz-scope bcr-page community-scope community-subject" data-subject={subject}>
      <Helmet><title>Cadastrar empresa | Achegue-se</title><meta name="description" content="Cadastre sua empresa no Achegue-se em etapas simples." /><meta name="robots" content="noindex, nofollow" /></Helmet>
      <header className="bcr-head">
        <button type="button" className="biz-back" onClick={handleCancel} aria-label="Voltar às empresas">
          <ArrowLeft aria-hidden="true" />
        </button>
        <div>
          <h1 className="biz-title">{createVertical?.createCopy.title ?? "Cadastrar empresa"}</h1>
          <p className="biz-lead">Divulgue seu negócio{territoryLabel ? ` em ${territoryLabel}` : ""} de graça.</p>
        </div>
      </header>

      <div className="bcr-layout">
        <aside className="bcr-progress">
          <BusinessHouse lit={currentStep - 1} total={STEP_LABELS.length - 1} />
          <div>
            <StepProgress currentStep={currentStep} labels={STEP_LABELS} />
            <p className="bcr-progress__note">
              Preencha o essencial agora. Fotos, produtos e o resto dá para completar depois.
            </p>
          </div>
        </aside>

        <div className="bcr-form">
          {isError && error ? (
            <div className="bcr-alert" role="alert" data-uncertain={creationOutcomeUncertain ? "true" : undefined}>
              <strong>{creationOutcomeUncertain ? "Cadastro aguardando confirmação" : "Não foi possível criar a empresa."}</strong>
              <p>{error.message}</p>
              {creationOutcomeUncertain ? (
                <button type="button" className="biz-link" onClick={() => navigate(businessManagementRoutes.list())}>
                  Conferir minhas empresas
                </button>
              ) : null}
            </div>
          ) : null}

          <form onSubmit={handleFormSubmit} noValidate>
            {currentStep === 1 ? (
              <>
                <BasicInfoStep
                  contextTitle={createVertical ? "Identidade da instituição" : undefined}
                  contextDescription={createVertical?.createCopy.subtitle}
                  categoryLocked={Boolean(createVertical)}
                  categoryLockedHelp={createVertical?.createCopy.categoryLockedHelp}
                  nameLabel={createVertical?.createCopy.nameLabel}
                  namePlaceholder={createVertical?.createCopy.namePlaceholder}
                  descriptionPlaceholder={createVertical?.createCopy.descriptionPlaceholder}
                  name={form.watch("name") || ""}
                  category={selectedCategory || ""}
                  description={form.watch("description") || ""}
                  errors={getErrors()}
                  onNameChange={handleNameChange}
                  onCategoryChange={(value) => {
                    if (createVertical) return;
                    form.setValue("category", value as BusinessCategory, { shouldDirty: true });
                    form.clearErrors("category");
                  }}
                  onDescriptionChange={(value) => {
                    form.setValue("description", value, { shouldDirty: true });
                    form.clearErrors("description");
                  }}
                />

                <details className="bcr-more bcr-advanced">
                  <summary>Mudar o link da página</summary>
              <BusinessSlugSection
                slug={form.watch("slug") || ""}
                onSlugChange={handleSlugChange}
                category={selectedCategory}
                businessName={form.watch("name") || ""}
                isVerifiedOfficial={false}
                stateName={locationData?.stateName || fallbackTerritory?.state}
                cityName={locationData?.cityName || fallbackTerritory?.city}
                districtName={locationData?.neighborhoodName || fallbackTerritory?.district}
                manualMode={slugManualMode}
                onManualModeChange={setSlugManualMode}
                onResetToAuto={handleResetSlugToAuto}
              />
                </details>

                {step1Attempted && step1ErrorMessages.length > 0 ? (
                  <p className="biz-error mt-5" role="status">
                    Falta conferir {step1ErrorMessages.length === 1 ? "um campo" : `${step1ErrorMessages.length} campos`} acima.
                  </p>
                ) : null}

                <div className="biz-actions">
                  <button type="button" className="biz-button" data-quiet onClick={handleCancel}>Cancelar</button>
                  <button type="button" className="biz-button" onClick={handleNextStep1}>Continuar</button>
                </div>
              </>
            ) : null}

          {(currentStep === 2 || currentStep === 3) && (
            <ContactLocationStep
              mode={currentStep === 2 ? "location" : "contact"}
              category={selectedCategory}
              phone={form.watch("phone") || ""}
              whatsapp={form.watch("whatsapp") || ""}
              email={form.watch("email") || ""}
              locationId={form.watch("location_id") || null}
              locationData={locationData}
              preferredStateName={preferredStateName}
              preferredCityName={preferredCityName}
              addressStreet={form.watch("address_street") || ""}
              addressNumber={form.watch("address_number") || ""}
              addressComplement={form.watch("address_complement") || ""}
              postalCode={form.watch("postal_code") || ""}
              hours={form.watch("horario_funcionamento") ?? {}}
              selectedModos={form.watch("modos_atendimento") || ["presencial"]}
              errors={getErrors()}
              onPhoneChange={(value) => form.setValue("phone", value, { shouldDirty: true })}
              onWhatsappChange={(value) => form.setValue("whatsapp", value, { shouldDirty: true })}
              onEmailChange={(value) => form.setValue("email", value, { shouldDirty: true })}
              onLocationChange={handleLocationChange}
              onAddressStreetChange={(value) => form.setValue("address_street", value, { shouldDirty: true })}
              onAddressNumberChange={(value) => form.setValue("address_number", value, { shouldDirty: true })}
              onAddressComplementChange={(value) => form.setValue("address_complement", value, { shouldDirty: true })}
              onPostalCodeChange={(value) => form.setValue("postal_code", value, { shouldDirty: true })}
              onHoursChange={(value) => {
                // Dia incompleto fica no rascunho; a etapa só avança com todos válidos.
                form.setValue("horario_funcionamento", value as CreateBusinessInput["horario_funcionamento"], { shouldDirty: true });
                form.clearErrors("horario_funcionamento");
              }}
              onModosChange={(value) => form.setValue("modos_atendimento", value, { shouldDirty: true })}
              onBack={() => setCurrentStep(currentStep === 2 ? 1 : 2)}
              onNext={currentStep === 2 ? handleNextLocation : handleNextStep2}
            />
          )}

            {currentStep === 4 ? (
              <section className="biz-section" aria-labelledby="bcr-photos-title">
                <header>
                  <h2 id="bcr-photos-title">Fotos</h2>
                  <p>Use imagens reais do seu negócio. Se não tiver agora, pode pular.</p>
                </header>
                <div className="biz-group">
                  <PhotoField
                    label="Logo"
                    hint="Imagem quadrada, até 5 MB."
                    preview={logoPreview}
                    file={logoFile}
                    onChange={setLogoFile}
                  />
                  <PhotoField
                    label="Foto de capa"
                    hint="Imagem deitada, até 5 MB."
                    preview={bannerPreview}
                    file={bannerFile}
                    onChange={setBannerFile}
                    wide
                  />
                </div>
                <div className="biz-actions">
                  <button type="button" className="biz-button" data-quiet onClick={() => setCurrentStep(3)}>Voltar</button>
                  <button type="button" className="biz-button" onClick={() => setCurrentStep(5)}>Revisar</button>
                </div>
              </section>
            ) : null}

            {currentStep === 5 ? (
              <section className="biz-section" aria-labelledby="bcr-review-title">
                <header>
                  <h2 id="bcr-review-title">Revisar e publicar</h2>
                  <p>Confira antes de abrir a porta.</p>
                </header>

                <dl className="bcr-review">
                  <ReviewRow label="Empresa" value={form.watch("name")} detail={getBusinessCategoryLabel(selectedCategory)} onEdit={() => setCurrentStep(1)} />
                  <ReviewRow label="Descrição" value={form.watch("description") || "Não informada"} onEdit={() => setCurrentStep(1)} />
                  <ReviewRow
                    label="Localização"
                    value={locationData ? `${locationData.neighborhoodName}, ${locationData.cityName}` : "Território selecionado"}
                    detail={[
                      form.watch("address_street"),
                      form.watch("address_number"),
                      form.watch("address_complement"),
                      form.watch("postal_code") && `CEP ${form.watch("postal_code")}`,
                    ].filter(Boolean).join(", ") || "Sem endereço fixo"}
                    onEdit={() => setCurrentStep(2)}
                  />
                  <ReviewRow
                    label="Contato"
                    value={[form.watch("whatsapp"), form.watch("phone"), form.watch("email")].filter(Boolean).join(", ") || "Não informado"}
                    onEdit={() => setCurrentStep(3)}
                  />
                  <ReviewRow
                    label="Fotos"
                    value={[logoFile && "Logo", bannerFile && "Capa"].filter(Boolean).join(" e ") || "Nenhuma por enquanto"}
                    onEdit={() => setCurrentStep(4)}
                  />
                </dl>

                <fieldset className="biz-group bcr-links">
                  <legend>Links oficiais (opcional)</legend>
                  <p className="biz-hint" role="status">{provenanceMessage}</p>
                  <div className="biz-fields" data-columns="2">
                    <BusinessField id="instagram" label="Instagram">
                      <input id="instagram" type="text" placeholder="@suaempresa" value={form.watch("instagram") || ""} onChange={(event) => form.setValue("instagram", event.target.value, { shouldDirty: true })} />
                    </BusinessField>
                    <BusinessField id="facebook" label="Facebook">
                      <input id="facebook" type="text" placeholder="facebook.com/suaempresa" value={form.watch("facebook") || ""} onChange={(event) => form.setValue("facebook", event.target.value, { shouldDirty: true })} />
                    </BusinessField>
                    <BusinessField id="website" label="Site" wide>
                      <input id="website" type="url" inputMode="url" placeholder="https://www.suaempresa.com.br" value={form.watch("website") || ""} onChange={(event) => form.setValue("website", event.target.value, { shouldDirty: true })} />
                    </BusinessField>
                  </div>
                </fieldset>

                <details className="bcr-more" open={Boolean(sourceError) || undefined}>
                  <summary>Estou cadastrando a empresa de outra pessoa</summary>
                  <div className="biz-fields">
                    <BusinessField
                      id="provenance-source-url"
                      label="De onde vieram os dados?"
                      hint="Cole o endereço da página, começando com https."
                      error={sourceError ?? undefined}
                    >
                      <input id="provenance-source-url" type="url" inputMode="url" placeholder="https://" value={sourceUrl} onChange={(event) => { setSourceUrl(event.target.value); setSourceError(null); }} aria-invalid={Boolean(sourceError)} />
                    </BusinessField>
                    <BusinessField id="provenance-method" label="Como você conseguiu?">
                      <select id="provenance-method" value={sourceMethod} onChange={(event) => setSourceMethod(event.target.value as ProvenanceMethod)}>
                        <option value="site-oficial">Site oficial</option>
                        <option value="instagram-oficial">Instagram oficial</option>
                        <option value="google-maps">Google Maps</option>
                        <option value="visita-presencial">Visita presencial</option>
                        <option value="telefone">Telefone</option>
                        <option value="outro">Outro</option>
                      </select>
                    </BusinessField>
                  </div>
                </details>

                <p className="biz-hint mt-6" role="status">
                  {isCreating
                    ? logoFile || bannerFile
                      ? "Enviando suas imagens e publicando. Pode levar alguns segundos: não feche esta página."
                      : "Publicando sua empresa. Pode levar alguns segundos: não feche esta página."
                    : "Depois de publicar, você muda tudo pela Central da empresa."}
                </p>
                <div className="biz-actions">
                  <button type="button" className="biz-button" data-quiet onClick={() => setCurrentStep(4)}>Voltar</button>
                  <button
                    type="button"
                    className="biz-button"
                    disabled={isCreating || creationOutcomeUncertain}
                    onClick={() => void handleCreate()}
                  >
                    {creationOutcomeUncertain ? "Verifique suas empresas" : isCreating ? "Publicando…" : "Publicar empresa"}
                  </button>
                </div>
              </section>
            ) : null}
          </form>
        </div>
      </div>
    </div>
  );
}

function PhotoField({
  label,
  hint,
  preview,
  file,
  onChange,
  wide = false,
}: {
  label: string;
  hint: string;
  preview: string | null;
  file: File | null;
  onChange: (file: File | null) => void;
  wide?: boolean;
}) {
  const shape = wide ? "wide" : undefined;
  return (
    <div className="biz-picture" data-shape={shape}>
      <span className="biz-picture__frame" data-shape={shape}>
        {preview ? <img src={preview} alt="" /> : <ImagePlus aria-hidden="true" />}
      </span>
      <div className="grid justify-items-start gap-0.5">
        <strong className="font-medium">{label}</strong>
        <p className="biz-hint">{hint}</p>
        <div className="flex gap-5">
          <label className="biz-link bcr-file">
            {file ? "Trocar" : "Adicionar"}<span className="sr-only"> {label.toLocaleLowerCase("pt-BR")}</span>
            <input type="file" accept="image/*" onChange={(event) => onChange(event.target.files?.[0] ?? null)} />
          </label>
          {file ? (
            <button type="button" className="biz-link" onClick={() => onChange(null)}>
              Tirar<span className="sr-only"> {label.toLocaleLowerCase("pt-BR")}</span>
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function ReviewRow({ label, value, detail, onEdit }: { label: string; value: string; detail?: string; onEdit: () => void }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {value}
        {detail ? <small>{detail}</small> : null}
      </dd>
      <dd>
        <button type="button" className="biz-link" onClick={onEdit}>
          Mudar<span className="sr-only"> {label.toLocaleLowerCase("pt-BR")}</span>
        </button>
      </dd>
    </div>
  );
}
