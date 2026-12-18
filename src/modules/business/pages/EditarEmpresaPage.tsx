import { extractErrorMessage, getErrorDetails } from "@/shared/utils/friendlyError";
/**
 * EDITAR EMPRESA PAGE - SSOT completo
 */

import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useForm, type FieldPath, type FieldPathValue, type SetValueConfig } from "react-hook-form";
import { zodV3FormResolver } from "@/shared/validation/zodV3FormResolver";
import { Building2, Eye, MapPin } from "lucide-react";
import { toast } from "sonner";
import { useSessionContext } from "@/core/session";
import { businessManagementRoutes } from "@/core/business/utils/businessManagementRoutes";
import { useBusinessEdit, useBusinessEditImageUpload } from "@/modules/business/hooks/useBusinessEdit";
import { shouldHydrateBusinessEditForm } from "@/modules/business/utils/shouldHydrateBusinessEditForm";
<<<<<<< ours
import { useCommaListText } from "@/modules/business/hooks/useCommaListText";
=======
import {
  formatCommaSeparatedList,
  formatCoordinateInput,
  parseCommaSeparatedList,
  parseCoordinateInput,
} from "@/modules/business/utils/businessEditInput";
>>>>>>> theirs
import { updateBusinessSchema } from "@/shared/schemas/business/businessSchemas";
import type {
  UpdateBusinessInput,
  BusinessCategory,
} from "@/core/business/types";
import { StepProgress } from "@/modules/business/components/edit/StepProgress";
import { BasicInfoStep } from "@/modules/business/components/edit/BasicInfoStep";
import { ContactStep } from "@/modules/business/components/edit/ContactStep";
import { ExtrasStep } from "@/modules/business/components/edit/ExtrasStep";
import { BusinessSlugSection } from "@/modules/business/components/identity/BusinessSlugSection";
import { useBusinessSlugSaveGuard } from "@/modules/business/components/identity/useBusinessSlugSaveGuard";
import { IdentityChangeConfirmDialog } from "@/core/public-identity/components/IdentityChangeConfirmDialog";
import { useMultiProfileContext } from "@/core/profiles/contexts/multi-profile-runtime-context";
import { ActiveProfileBadge } from "@/core/profiles/components/ActiveProfileBadge";
import { useIdentitySaveLogger } from "@/core/public-identity/hooks/useIdentitySaveLogger";
import { BusinessCoverageSettings } from "@/modules/business/components/coverage";
import "./EditarEmpresaPage.css";
import {
  evaluateBusinessSlugSafety,
  isBusinessSlugSafetyBypassAllowed,
} from "@/core/public-identity/domain/businessSlugSafety";
import { useActiveBusinessDashboardContext } from "@/modules/business/dashboard/businessDashboardContext";
import {
  getBusinessCategoryLabel,
  normalizeBusinessCategoryId,
} from "@/shared/taxonomy/businessCategories";
import { MEDIA_IMAGE_SOURCE_MIME_TYPES, MEDIA_PRESET_CLIENT_CONFIG } from "@/core/media/config/mediaPresets";

export default function EditarEmpresaPage() {
  const navigate = useNavigate();
  const { businessId, business } = useActiveBusinessDashboardContext();
  const { user } = useSessionContext();
  const { effectiveProfile } = useMultiProfileContext();
  const [currentStep, setCurrentStep] = useState(1);
  const [slug, setSlug] = useState("");
  const [originalSlug, setOriginalSlug] = useState("");

  // Refs para upload de imagens
  const logoRef = useRef<HTMLInputElement>(null);
  const capaRef = useRef<HTMLInputElement>(null);
  const initializedBusinessProfileIdRef = useRef<string | null>(null);
  const logoUploadSequenceRef = useRef(0);
  const capaUploadSequenceRef = useRef(0);
  const pendingMediaUploadsRef = useRef(0);
  const [pendingMediaUploads, setPendingMediaUploads] = useState(0);

  // Late responses for another Business must never update this form.
  useEffect(() => {
    ++logoUploadSequenceRef.current;
    ++capaUploadSequenceRef.current;
  }, [businessId]);

  // Raw text for list/coordinate fields: the form stores the parsed value,
  // so typing a trailing comma/decimal separator is preserved on screen
  // while dirty detection compares parsed values against the baseline.
  const [especialidadesText, setEspecialidadesText] = useState("");
  const [facilidadesText, setFacilidadesText] = useState("");
  const [latitudeText, setLatitudeText] = useState("");
  const [longitudeText, setLongitudeText] = useState("");
  // Estados para preview de imagens
  const [logoPreview, setLogoPreview] = useState<string>("");
  const [capaPreview, setCapaPreview] = useState<string>("");

  const { updateBusiness, isLoading: saving } = useBusinessEdit({
    onSuccess: () => {
      if (businessId) {
        navigate(businessManagementRoutes.dados(businessId));
      }
    },
  });

  const { mutateAsync: uploadImage, isPending: uploading } = useBusinessEditImageUpload(businessId);
  const uploadBusinessImage = (file: File, folder: "logos" | "banners") =>
    uploadImage({ file, folder });

  const { logAttempt, logSuccess, logError } = useIdentitySaveLogger({
    entityType: 'business',
    entityId: businessId!,
    userId: user?.id ?? "unknown-user",
    page: 'EditarEmpresaPage',
  });

  const form = useForm<UpdateBusinessInput>({
    resolver: zodV3FormResolver<UpdateBusinessInput>(updateBusinessSchema),
    defaultValues: {
      name: "",
      description: "",
      category: "outros",
      phone: "",
      whatsapp: "",
      email: "",
      address: "",
      website: "",
      instagram: "",
      facebook: "",
      formas_pagamento: [],
      especialidades: [],
      facilidades: [],
      modos_atendimento: ["presencial"],
    },
  });

  const formDirty = form.formState.isDirty;

<<<<<<< ours
<<<<<<< ours
  // Toda edição passa por aqui: setValue sem shouldDirty não marca o form
  // como sujo e a re-hidratação abaixo sobrescreveria o que foi digitado.
  const setField = <K extends FieldPath<UpdateBusinessInput>>(
    name: K,
    value: FieldPathValue<UpdateBusinessInput, K>,
    options?: SetValueConfig,
  ) => form.setValue(name, value, { shouldDirty: true, ...options });

  // Especialidades/Facilidades: texto cru enquanto digita, parse no blur.
  const especialidadesText = useCommaListText({
    value: form.watch("especialidades"),
    onCommit: (items) => setField("especialidades", items),
    resetKey: businessId,
  });
  const facilidadesText = useCommaListText({
    value: form.watch("facilidades"),
    onCommit: (items) => setField("facilidades", items),
    resetKey: businessId,
  });
  const hasUncommittedCommaText =
    especialidadesText.hasUncommittedText || facilidadesText.hasUncommittedText;
=======
  // SSOT de edição: toda alteração do usuário passa por aqui e marca
  // shouldDirty — sem isso isDirty fica falso e a reidratação
  // (shouldHydrateBusinessEditForm) sobrescreve edições não salvas.
  const setFieldValue = <K extends keyof UpdateBusinessInput>(
    field: K,
    value: UpdateBusinessInput[K],
    shouldValidate = false,
  ) => form.setValue(field, value, { shouldDirty: true, shouldValidate });
>>>>>>> theirs
=======
  // Every user edit must go through here: react-hook-form only recomputes
  // dirty state with shouldDirty, and hydration relies on it to never
  // overwrite unsaved fields on a same-Business refetch. Reverting a field
  // to its hydrated value clears dirty again (deep comparison).
  const setField = <K extends keyof UpdateBusinessInput>(
    field: K,
    value: UpdateBusinessInput[K],
  ) => form.setValue(field, value, { shouldDirty: true });
>>>>>>> theirs

  useEffect(() => {
    if (
      !business ||
      !shouldHydrateBusinessEditForm({
        routeProfileId: businessId,
        loadedProfileId: business.profile_id,
        initializedProfileId: initializedBusinessProfileIdRef.current,
        hasUnsavedFields: formDirty || hasUncommittedCommaText,
        hasUnsavedSlug: slug !== originalSlug,
        hasPendingUploads: pendingMediaUploadsRef.current > 0,
      })
    ) return;

    initializedBusinessProfileIdRef.current = businessId;
    form.reset({
      name: business.name,
      description: business.description,
      // SSOT da taxonomia: o normalizador local divergia (ex.: "gastronomia"
      // e "Farmácia" viravam "outros") e salvar sobrescrevia a categoria real.
      category: normalizeBusinessCategoryId(business.category),
      phone: business.phone || "",
      whatsapp: business.whatsapp || "",
      email: business.email || "",
      address:
        business.business_address ||
        [business.address?.street, business.address?.number, business.address?.complement]
          .filter(Boolean)
          .join(", "),
      website: business.website || "",
      instagram: business.instagram || "",
      facebook: business.facebook || "",
      formas_pagamento: business.formas_pagamento || [],
      especialidades: business.especialidades || [],
      facilidades: business.facilidades || [],
      modos_atendimento: business.modos_atendimento || ["presencial"],
      latitude: business.address?.latitude ?? undefined,
      longitude: business.address?.longitude ?? undefined,
    });

    setEspecialidadesText(formatCommaSeparatedList(business.especialidades));
    setFacilidadesText(formatCommaSeparatedList(business.facilidades));
    setLatitudeText(formatCoordinateInput(business.address?.latitude));
    setLongitudeText(formatCoordinateInput(business.address?.longitude));

    // Inicializar previews de imagens
    setLogoPreview(business.logo_url || "");
    setCapaPreview(business.banner_url || "");

    // Reset both fields for every business identity, including empty slugs.
    const businessSlug = business.slug ?? "";
    setSlug(businessSlug);
    setOriginalSlug(businessSlug);
  }, [business, businessId, form, formDirty, hasUncommittedCommaText, slug, originalSlug]);

  const handleNextStep1 = () => {
    form.trigger(["name", "description", "category"]).then((isValid) => {
      if (isValid) setCurrentStep(2);
    });
  };

  const handleNextStep2 = () => {
    form.trigger(["phone", "whatsapp", "email", "address"]).then((isValid) => {
      if (isValid) setCurrentStep(3);
    });
  };

  // Handlers de upload de imagens
  const handleLogoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validar tamanho (5MB)
    if (file.size > MEDIA_PRESET_CLIENT_CONFIG.business_logo.maxSourceBytes) {
      toast.error("Imagem muito grande. Máximo 5MB");
      return;
    }

    // Validar tipo
    if (!MEDIA_IMAGE_SOURCE_MIME_TYPES.some((type) => type === file.type)) {
      toast.error("Use uma imagem JPEG, PNG, WebP ou GIF");
      return;
    }

    const uploadId = ++logoUploadSequenceRef.current;
    ++pendingMediaUploadsRef.current;
    setPendingMediaUploads(pendingMediaUploadsRef.current);
    try {
      const url = await uploadBusinessImage(file, "logos");
      if (uploadId !== logoUploadSequenceRef.current) return;
<<<<<<< ours
      setField("logo_url", url, { shouldValidate: true });
=======
      setFieldValue("logo_url", url, true);
>>>>>>> theirs
      setLogoPreview(url);
      toast.success("Logo enviado. Salve as alterações para publicá-lo.");
    } catch {
      // The canonical upload hook displays the failure; retain the prior image.
    } finally {
      --pendingMediaUploadsRef.current;
      setPendingMediaUploads(pendingMediaUploadsRef.current);
    }
  };

  const handleCapaChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validar tamanho (5MB)
    if (file.size > MEDIA_PRESET_CLIENT_CONFIG.business_banner.maxSourceBytes) {
      toast.error("Imagem muito grande. Máximo 5MB");
      return;
    }

    // Validar tipo
    if (!MEDIA_IMAGE_SOURCE_MIME_TYPES.some((type) => type === file.type)) {
      toast.error("Use uma imagem JPEG, PNG, WebP ou GIF");
      return;
    }

    const uploadId = ++capaUploadSequenceRef.current;
    ++pendingMediaUploadsRef.current;
    setPendingMediaUploads(pendingMediaUploadsRef.current);
    try {
      const url = await uploadBusinessImage(file, "banners");
      if (uploadId !== capaUploadSequenceRef.current) return;
<<<<<<< ours
      setField("banner_url", url, { shouldValidate: true });
=======
      setFieldValue("banner_url", url, true);
>>>>>>> theirs
      setCapaPreview(url);
      toast.success("Capa enviada. Salve as alterações para publicá-la.");
    } catch {
      // The canonical upload hook displays the failure; retain the prior image.
    } finally {
      --pendingMediaUploadsRef.current;
      setPendingMediaUploads(pendingMediaUploadsRef.current);
    }
  };

  const doSave = form.handleSubmit(async (data) => {
    if (!businessId) return;
    if (pendingMediaUploadsRef.current > 0) {
      toast.error("Aguarde o envio das imagens antes de salvar a empresa.");
      return;
    }

    const isVerifiedOfficial = Boolean(business?.is_verified);
    if (
      slug &&
      !isBusinessSlugSafetyBypassAllowed({ isVerifiedOfficial })
    ) {
      const slugSafety = evaluateBusinessSlugSafety({
        businessName: data.name ?? business?.name ?? "",
        slug,
      });
      if (slugSafety.status === "review") {
        toast.error(
          "O link público está muito diferente do nome do negócio. Ajuste para manter autenticidade.",
        );
        return;
      }
    }

    const hasSlugChange = slug !== originalSlug && originalSlug;
    if (hasSlugChange) {
      logAttempt(originalSlug, slug);
    }

    try {
      await updateBusiness({ id: businessId, data: { ...data, slug } });
      if (hasSlugChange) {
        logSuccess(originalSlug, slug);
      }
    } catch (error) {
      if (hasSlugChange) {
        const errorCode = getErrorDetails(error).code || undefined;
        logError(originalSlug, slug, extractErrorMessage(error) || "Erro ao salvar", errorCode);
      }
      throw error;
    }
  });

  const { triggerSave: triggerSlugGuardedSave, confirmProps: slugConfirmProps } =
    useBusinessSlugSaveGuard({
      slug,
      originalSlug,
      onSave: () => doSave(),
    });

  // Salvar sem blur (Enter/clique) não pode perder o texto cru das listas.
  const handleSave = () => {
    especialidadesText.commit();
    facilidadesText.commit();
    triggerSlugGuardedSave();
  };

  // Helper to extract error messages
  const getErrors = (): Record<string, string> => {
    const formErrors = form.formState.errors;

    return Object.fromEntries(
      Object.entries(formErrors).flatMap(([key, error]) =>
        error?.message ? [[key, error.message as string]] : [],
      ),
    );
  };

  return (
    <div className="business-edit-page space-y-4">
      <h1 className="business-management-title">Editar empresa</h1>

      <div className="business-edit-content space-y-4">
        <StepProgress currentStep={currentStep} totalSteps={3} />

        {/* Autoria explícita */}
        {effectiveProfile && (
          <ActiveProfileBadge profile={effectiveProfile} action="editando como" />
        )}

        <div className="business-edit-layout">
          <form onSubmit={handleSave}>
            {currentStep === 1 && (
            <>
              <BasicInfoStep
                name={form.watch("name") || ""}
<<<<<<< ours
<<<<<<< ours
                onNameChange={(value) => setField("name", value)}
                description={form.watch("description") || ""}
                onDescriptionChange={(value) => setField("description", value)}
                category={form.watch("category") || "outros"}
                onCategoryChange={(value) =>
                  setField("category", value as BusinessCategory)
=======
                onNameChange={(value) => setFieldValue("name", value)}
                description={form.watch("description") || ""}
                onDescriptionChange={(value) =>
                  setFieldValue("description", value)
                }
                category={form.watch("category") || "outros"}
                onCategoryChange={(value) =>
                  setFieldValue("category", value as BusinessCategory)
>>>>>>> theirs
=======
                onNameChange={(value) => setField("name", value)}
                description={form.watch("description") || ""}
                onDescriptionChange={(value) =>
                  setField("description", value)
                }
                category={form.watch("category") || "outros"}
                onCategoryChange={(value) =>
                  setField("category", value as BusinessCategory)
>>>>>>> theirs
                }
                logoPreview={logoPreview}
                logoRef={logoRef}
                onLogoChange={handleLogoChange}
                uploading={uploading || pendingMediaUploads > 0}
                errors={getErrors()}
                onCancel={() => navigate(businessManagementRoutes.overview(businessId))}
                onNext={handleNextStep1}
              />
              <BusinessSlugSection
                slug={slug}
                onSlugChange={setSlug}
                businessId={businessId}
                originalSlug={originalSlug}
                businessName={form.watch("name") || business?.name || ""}
                isVerifiedOfficial={Boolean(business?.is_verified)}
              />
              <IdentityChangeConfirmDialog {...slugConfirmProps} />
            </>
            )}

            {currentStep === 2 && (
            <ContactStep
              phone={form.watch("phone") || ""}
<<<<<<< ours
<<<<<<< ours
=======
>>>>>>> theirs
              onPhoneChange={(value) => setField("phone", value)}
              whatsapp={form.watch("whatsapp") || ""}
              onWhatsappChange={(value) => setField("whatsapp", value)}
              email={form.watch("email") || ""}
              onEmailChange={(value) => setField("email", value)}
              address={form.watch("address") || ""}
              onAddressChange={(value) => setField("address", value)}
<<<<<<< ours
              latitude={form.watch("latitude")}
              onLatitudeChange={(value) => setField("latitude", value)}
              longitude={form.watch("longitude")}
              onLongitudeChange={(value) => setField("longitude", value)}
              selectedModos={form.watch("modos_atendimento") || []}
              onModosChange={(value) => setField("modos_atendimento", value)}
=======
              onPhoneChange={(value) => setFieldValue("phone", value)}
              whatsapp={form.watch("whatsapp") || ""}
              onWhatsappChange={(value) => setFieldValue("whatsapp", value)}
              email={form.watch("email") || ""}
              onEmailChange={(value) => setFieldValue("email", value)}
              address={form.watch("address") || ""}
              onAddressChange={(value) => setFieldValue("address", value)}
              latitude={form.watch("latitude")}
              onLatitudeChange={(value) => setFieldValue("latitude", value)}
              longitude={form.watch("longitude")}
              onLongitudeChange={(value) => setFieldValue("longitude", value)}
              selectedModos={form.watch("modos_atendimento") || []}
              onModosChange={(value) =>
                setFieldValue("modos_atendimento", value)
=======
              latitude={latitudeText}
              onLatitudeChange={(value) => {
                setLatitudeText(value);
                setField("latitude", parseCoordinateInput(value));
              }}
              longitude={longitudeText}
              onLongitudeChange={(value) => {
                setLongitudeText(value);
                setField("longitude", parseCoordinateInput(value));
              }}
              selectedModos={form.watch("modos_atendimento") || []}
              onModosChange={(value) =>
                setField("modos_atendimento", value)
>>>>>>> theirs
              }
>>>>>>> theirs
              errors={getErrors()}
              onBack={() => setCurrentStep(1)}
              onNext={handleNextStep2}
            />
            )}

            {currentStep === 3 && (
            <>
              <ExtrasStep
                category={form.watch("category")}
                capaPreview={capaPreview}
                capaRef={capaRef}
                onCapaChange={handleCapaChange}
                uploading={uploading}
                website={form.watch("website") || ""}
<<<<<<< ours
<<<<<<< ours
                onWebsiteChange={(value) => setField("website", value)}
                instagram={form.watch("instagram") || ""}
                onInstagramChange={(value) => setField("instagram", value)}
                facebook={form.watch("facebook") || ""}
<<<<<<< ours
                onFacebookChange={(value) => setField("facebook", value)}
=======
                onFacebookChange={(value) => form.setValue("facebook", value)}
                errors={getErrors()}
>>>>>>> theirs
                selectedPagamentos={form.watch("formas_pagamento") || []}
                onPagamentosChange={(value) =>
                  setField("formas_pagamento", value)
=======
                onWebsiteChange={(value) => setFieldValue("website", value)}
                instagram={form.watch("instagram") || ""}
                onInstagramChange={(value) => setFieldValue("instagram", value)}
                facebook={form.watch("facebook") || ""}
                onFacebookChange={(value) => setFieldValue("facebook", value)}
                selectedPagamentos={form.watch("formas_pagamento") || []}
                onPagamentosChange={(value) =>
                  setFieldValue("formas_pagamento", value)
                }
                especialidades={(form.watch("especialidades") || []).join(", ")}
                onEspecialidadesChange={(value) =>
                  setFieldValue(
                    "especialidades",
                    value
                      .split(",")
                      .map((s) => s.trim())
                      .filter(Boolean),
                  )
                }
                facilidades={(form.watch("facilidades") || []).join(", ")}
                onFacilidadesChange={(value) =>
                  setFieldValue(
                    "facilidades",
                    value
                      .split(",")
                      .map((s) => s.trim())
                      .filter(Boolean),
                  )
>>>>>>> theirs
                }
                especialidades={especialidadesText.text}
                onEspecialidadesChange={especialidadesText.onChange}
                onEspecialidadesBlur={especialidadesText.onBlur}
                facilidades={facilidadesText.text}
                onFacilidadesChange={facilidadesText.onChange}
                onFacilidadesBlur={facilidadesText.onBlur}
=======
                onWebsiteChange={(value) => setField("website", value)}
                instagram={form.watch("instagram") || ""}
                onInstagramChange={(value) => setField("instagram", value)}
                facebook={form.watch("facebook") || ""}
                onFacebookChange={(value) => setField("facebook", value)}
                selectedPagamentos={form.watch("formas_pagamento") || []}
                onPagamentosChange={(value) =>
                  setField("formas_pagamento", value)
                }
                especialidades={especialidadesText}
                onEspecialidadesChange={(value) => {
                  setEspecialidadesText(value);
                  setField("especialidades", parseCommaSeparatedList(value));
                }}
                facilidades={facilidadesText}
                onFacilidadesChange={(value) => {
                  setFacilidadesText(value);
                  setField("facilidades", parseCommaSeparatedList(value));
                }}
>>>>>>> theirs
                saving={saving || pendingMediaUploads > 0}
                onBack={() => setCurrentStep(2)}
                onSave={handleSave}
              />

              {/* Area de cobertura */}
              <div className="mt-6">
                {business.business_data_id ? (
                  <BusinessCoverageSettings
                    businessDataId={business.business_data_id}
                    locationId={business.location_id}
                  />
                ) : (
                  <div
                    role="alert"
                    className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"
                  >
                    A cobertura não pode ser alterada porque os dados canônicos da empresa não foram carregados.
                  </div>
                )}
              </div>
            </>
            )}
          </form>

          <aside className="business-edit-preview" aria-label="Pré-visualização da empresa">
            <div className="business-edit-preview__title">
              <Eye className="h-4 w-4" aria-hidden="true" />
              <div>
                <h2>Pré-visualização</h2>
                <p>Como as informações principais aparecem para o público.</p>
              </div>
            </div>
            <div className="business-edit-preview__card">
              <div className="business-edit-preview__cover">
                {capaPreview ? <img src={capaPreview} alt="" /> : null}
              </div>
              <div className="business-edit-preview__body">
                <span className="business-edit-preview__avatar">
                  {logoPreview ? <img src={logoPreview} alt="" /> : <Building2 aria-hidden="true" />}
                </span>
                <div className="min-w-0">
                  <p className="business-edit-preview__category">
                    {getBusinessCategoryLabel(form.watch("category") || business.category)}
                  </p>
                  <h3>{form.watch("name") || business.name}</h3>
                </div>
                <p className="business-edit-preview__description">
                  {form.watch("description") || "Adicione uma descrição para apresentar a empresa."}
                </p>
                <div className="business-edit-preview__location">
                  <MapPin className="h-4 w-4" aria-hidden="true" />
                  <span>{form.watch("address") || business.business_address || "Endereço não informado"}</span>
                </div>
              </div>
            </div>
            <p className="business-edit-preview__note">
              A página pública é atualizada somente depois de salvar as alterações.
            </p>
          </aside>
        </div>
      </div>
    </div>
  );
}
