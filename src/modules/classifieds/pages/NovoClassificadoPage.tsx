/**
 * ✏️ NOVO CLASSIFICADO PAGE — Criação Completa Multi-Step
 *
 * ✅ 8 seções: Info, Preço, Localização, Fotos, Detalhes, Contato, Visibilidade, Preview
 * ✅ SSOT — categorias, tipos de preço, campos dinâmicos de constants/
 * ✅ Service layer — zero lógica de negócio no componente
 * ✅ Responsivo mobile-first + desktop
 * ✅ Design system tokens
 */
import { logger } from '@/shared/utils/logger';
import React, { useState, useRef, useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { MOTION_DURATION_S } from '@/shared/constants/motion';
import { toast } from "sonner";
import { useSessionContext } from "@/core/session";
import { useAppUrls } from "@/core/routing/hooks/useAppUrls";
import { createClassified } from "@/core/classifieds/services";
import { resolveClassifiedPrice } from "@/core/classifieds/services/classifieds.filters";
import { useClassifiedsLocation } from "@/modules/classifieds/hooks/useClassifiedsLocation";
import { useClassifiedImageUpload } from "@/modules/classifieds/hooks/useClassifiedImageUpload";
import { useMultiProfileContext } from "@/core/profiles/contexts/multi-profile-runtime-context";
import { CLASSIFIED_FORM_LIMITS } from "@/modules/classifieds/constants/form-limits";
import { CLASSIFIED_UPLOAD_LIMITS } from "@/core/classifieds/constants/upload-limits";
import { PriceStep } from "@/modules/classifieds/components/create/PriceStep";
import { CategoryFieldsStep } from "@/modules/classifieds/components/create/CategoryFieldsStep";
import { ContactStep } from "@/modules/classifieds/components/create/ContactStep";
import { PreviewStep } from "@/modules/classifieds/components/create/PreviewStep";
import {
  CreateBottomActions,
  CreateHeader,
  InfoStep,
  LocationStep,
  PhotosStep,
  VisibilityStep,
} from "./NovoClassificadoPageSections";
import { getStepAt, STEPS, type StepId } from "./NovoClassificadoSteps";
import {
  appendClassifiedPhotoItems,
  applyClassifiedPhotoPreview,
  moveClassifiedPhotoItem,
  removeClassifiedPhotoItem,
  type ClassifiedPhotoItem,
} from "./classifiedPhotoItems";
// ??? Page ?????????????????????????????????????????????????????

export default function NovoClassificadoPage() {
  const { activeProfile } = useSessionContext();
  const { effectiveProfile } = useMultiProfileContext();
  const navigate = useNavigate();
  const appUrls = useAppUrls();
  const {
    hasActiveLocation,
    activeLocationId,
    activeLocationName,
    validateLocationId,
  } = useClassifiedsLocation();

  const {
    uploadMultipleImages,
    uploading: uploadingImages,
    progress: uploadProgress,
  } = useClassifiedImageUpload();

  // Form state
  const [titulo, setTitulo] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [priceType, setPriceType] = useState("fixo");
  const [category, setCategory] = useState("");
  const [subcategory, setSubcategory] = useState("");
  const [condition, setCondition] = useState("usado");
  // Arquivo+preview num item só (onda 302B): listas paralelas
  // desalinhavam quando o FileReader concluía fora de ordem.
  const [photoItems, setPhotoItems] = useState<ClassifiedPhotoItem[]>([]);
  const photos = useMemo(() => photoItems.map((item) => item.file), [photoItems]);
  const photoPreviews = useMemo(
    () => photoItems.map((item) => item.preview),
    [photoItems],
  );
  const [details, setDetails] = useState<Record<string, string>>({});
  const [contactPhone, setContactPhone] = useState("");
  const [contactWhatsapp, setContactWhatsapp] = useState("");
  const [showPhone, setShowPhone] = useState(true);
  const [isActive, setIsActive] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // UI state
  const [currentStep, setCurrentStep] = useState<StepId>("info");
  const [publishing, setPublishing] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const currentStepIndex = STEPS.findIndex((s) => s.id === currentStep);

  // ─── Photo handlers ─────────────────────────────

  const handleAddPhotos = useCallback(
    async (files: FileList | File[]) => {
      const selected = Array.from(files).slice(0, CLASSIFIED_FORM_LIMITS.MAX_PHOTOS - photos.length);
      // Teto antes da leitura: o preview le cada arquivo inteiro em
      // memoria, entao o limite de upload vale ja na selecao.
      const fileArray = selected.filter(
        (file) => file.size <= CLASSIFIED_UPLOAD_LIMITS.MAX_FILE_SIZE_BYTES,
      );
      if (fileArray.length < selected.length) {
        toast.error(
          `Foto muito grande. Maximo: ${CLASSIFIED_UPLOAD_LIMITS.MAX_FILE_SIZE_BYTES / 1024 / 1024}MB`,
        );
      }
      if (fileArray.length === 0) return;

      // Item nasce com preview null na posição de seleção; a leitura
      // preenche por id, fora de ordem sem desalinhar (onda 302B).
      const { added } = appendClassifiedPhotoItems([], fileArray, () =>
        crypto.randomUUID(),
      );
      setPhotoItems((prev) =>
        [...prev, ...added].slice(0, CLASSIFIED_FORM_LIMITS.MAX_PHOTOS),
      );
      added.forEach((item) => {
        const reader = new FileReader();
        reader.onload = (e) => {
          const preview = e.target?.result;
          if (typeof preview !== "string") return;
          setPhotoItems((prev) =>
            applyClassifiedPhotoPreview(prev, item.id, preview),
          );
        };
        reader.readAsDataURL(item.file);
      });
    },
    [photos.length]
  );

  const removePhoto = useCallback((index: number) => {
    setPhotoItems((prev) => removeClassifiedPhotoItem(prev, index));
  }, []);

  const movePhoto = useCallback((from: number, to: number) => {
    setPhotoItems((prev) => moveClassifiedPhotoItem(prev, from, to));
  }, []);

  // ─── Detail change ──────────────────────────────

  const handleDetailChange = useCallback((key: string, value: string) => {
    setDetails((prev) => ({ ...prev, [key]: value }));
  }, []);

  // ─── Step validation ────────────────────────────

  const validateStep = useCallback(
    (step: StepId): boolean => {
      const newErrors: Record<string, string> = {};

      switch (step) {
        case "info":
          if (!titulo.trim()) newErrors.titulo = "Título obrigatório";
          else if (titulo.trim().length < 5) newErrors.titulo = "Mínimo 5 caracteres";
          if (!description.trim()) newErrors.description = "Descrição obrigatória";
          else if (description.trim().length < 10) newErrors.description = "Mínimo 10 caracteres";
          if (!category) newErrors.category = "Selecione uma categoria";
          break;
        case "price":
          if (priceType === "fixo" || priceType === "negociavel") {
            if (!price) newErrors.price = "Informe o valor";
            else if (resolveClassifiedPrice(priceType, price) === null)
              newErrors.price = "Valor deve ser maior que 0";
          }
          break;
        case "location":
          if (!hasActiveLocation) {
            newErrors.location = "Selecione uma localização ativa no sistema";
          }
          break;
      }

      setErrors(newErrors);
      return Object.keys(newErrors).length === 0;
    },
    [titulo, description, category, price, priceType, hasActiveLocation]
  );

  // ─── Navigation ─────────────────────────────────

  const goNext = useCallback(() => {
    if (!validateStep(currentStep)) return;
    const nextIdx = currentStepIndex + 1;
    const nextStep = getStepAt(nextIdx);
    if (nextStep) {
      setCurrentStep(nextStep.id);
    }
  }, [currentStep, currentStepIndex, validateStep]);

  const goPrev = useCallback(() => {
    const prevIdx = currentStepIndex - 1;
    const prevStep = getStepAt(prevIdx);
    if (prevStep) {
      setCurrentStep(prevStep.id);
    } else {
      navigate(-1);
    }
  }, [currentStepIndex, navigate]);

  const goToStep = useCallback(
    (step: StepId) => {
      const targetIdx = STEPS.findIndex((s) => s.id === step);
      // Allow going back freely, forward only if current validates
      if (targetIdx < currentStepIndex) {
        setCurrentStep(step);
      } else if (validateStep(currentStep)) {
        setCurrentStep(step);
      }
    },
    [currentStepIndex, currentStep, validateStep]
  );

  // ─── Completeness ───────────────────────────────

  const completeness = useMemo(() => {
    let filled = 0;
    const total = 7;
    if (titulo.trim()) filled++;
    if (description.trim()) filled++;
    if (category) filled++;
    if (price || priceType === "gratis" || priceType === "sob_consulta") filled++;
    if (hasActiveLocation) filled++;
    if (photos.length > 0) filled++;
    if (contactWhatsapp || contactPhone) filled++;
    return Math.round((filled / total) * 100);
  }, [titulo, description, category, price, priceType, hasActiveLocation, photos, contactWhatsapp, contactPhone]);


  // ─── Submit ─────────────────────────────────────

  const handlePublish = useCallback(async () => {
    // Final validation
    if (!titulo.trim() || !description.trim() || !category) {
      toast.error("Preencha todos os campos obrigatórios");
      setCurrentStep("info");
      return;
    }

    const locationId = activeLocationId;
    if (!locationId) {
      toast.error("Selecione uma localização ativa");
      setCurrentStep("location");
      return;
    }

    const valid = await validateLocationId(locationId);
    if (!valid) {
      toast.error("Localização inválida");
      setCurrentStep("location");
      return;
    }

    setPublishing(true);
    try {
      // 1. Upload das fotos (se houver)
      let photoUrls: string[] = [];
      if (photos.length > 0) {
        toast.info("Enviando fotos...");
        const uploadedImages = await uploadMultipleImages(photos);
        // Defesa (onda 290B): upload parcial/falho nunca vira anúncio
        // sem foto com sucesso — aborta antes de criar.
        if (uploadedImages.length !== photos.length) {
          throw new Error(
            "Nem todas as fotos foram enviadas. Tente novamente.",
          );
        }
        photoUrls = uploadedImages.map((image) => image.reference);
      }

      // 2. Criar anúncio
      const finalPrice = resolveClassifiedPrice(priceType, price);
      if ((priceType === "fixo" || priceType === "negociavel") && finalPrice === null) {
        toast.error("Informe um valor válido");
        setCurrentStep("price");
        return;
      }

      await createClassified(activeProfile.id, {
        title: titulo.trim(),
        description: description.trim(),
        price: finalPrice,
        category,
        condition,
        photos: photoUrls,
        location_id: locationId,
        // Etapa Visibilidade: desativado = rascunho (inactive),
        // nunca publicar ativo contra a escolha do vendedor.
        status: isActive ? "active" : "inactive",
      });

      toast.success(
        isActive
          ? "Anúncio publicado com sucesso!"
          : "Anúncio salvo como rascunho.",
      );
      navigate(appUrls.classifieds.list);
    } catch (error) {
      logger.error("Erro ao publicar:", error);
      toast.error("Erro ao publicar anúncio. Tente novamente.");
    } finally {
      setPublishing(false);
    }
  }, [
    titulo,
    description,
    price,
    priceType,
    category,
    condition,
    photos,
    isActive,
    activeProfile,
    activeLocationId,
    validateLocationId,
    uploadMultipleImages,
    navigate,
    appUrls,
  ]);

  // Redirect if no profile
  React.useEffect(() => {
    if (!activeProfile) {
      navigate(appUrls.auth.login);
    }
  }, [activeProfile, navigate, appUrls]);

  if (!activeProfile) {
    return null;
  }

  // ─── Render ─────────────────────────────────────

  return (
    <div className="flex flex-col min-h-full bg-background">
      <CreateHeader
        currentStepIndex={currentStepIndex}
        completeness={completeness}
        onBack={goPrev}
        onStepClick={goToStep}
      />

      {/* ─── Step Content ──────────────────────────── */}
      <AnimatePresence mode="wait">
        <motion.div
          key={currentStep}
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -20 }}
          transition={{ duration: MOTION_DURATION_S.normal }}
          className="flex-1 px-4 py-5 pb-28 max-w-3xl mx-auto w-full"
        >
          {/* STEP 1: Info */}
          {currentStep === "info" && (
            <InfoStep
              effectiveProfile={effectiveProfile}
              titulo={titulo}
              description={description}
              category={category}
              subcategory={subcategory}
              condition={condition}
              errors={errors}
              onTituloChange={setTitulo}
              onDescriptionChange={setDescription}
              onCategoryChange={(nextCategory) => {
                setCategory(nextCategory);
                setSubcategory("");
                setDetails({});
              }}
              onSubcategoryChange={setSubcategory}
              onConditionChange={setCondition}
            />
          )}

          {/* STEP 2: Pre?o */}
          {currentStep === "price" && (
            <PriceStep
              priceType={priceType}
              onPriceTypeChange={setPriceType}
              price={price}
              onPriceChange={setPrice}
              error={errors.price}
            />
          )}

          {/* STEP 3: Localiza??o */}
          {currentStep === "location" && (
            <LocationStep
              hasActiveLocation={hasActiveLocation}
              activeLocationName={activeLocationName}
              error={errors.location}
            />
          )}

          {/* STEP 4: Fotos */}
          {currentStep === "photos" && (
            <PhotosStep
              photoItems={photoItems}
              fileInputRef={fileInputRef}
              uploadingImages={uploadingImages}
              uploadProgress={uploadProgress}
              onAddPhotos={handleAddPhotos}
              onMovePhoto={movePhoto}
              onRemovePhoto={removePhoto}
            />
          )}

          {/* STEP 5: Detalhes Din?micos */}
          {currentStep === "details" && (
            <CategoryFieldsStep
              category={category}
              details={details}
              onChange={handleDetailChange}
            />
          )}

          {/* STEP 6: Contato */}
          {currentStep === "contact" && (
            <ContactStep
              phone={contactPhone}
              onPhoneChange={setContactPhone}
              whatsapp={contactWhatsapp}
              onWhatsappChange={setContactWhatsapp}
              showPhone={showPhone}
              onShowPhoneChange={setShowPhone}
            />
          )}

          {/* STEP 7: Visibilidade */}
          {currentStep === "visibility" && (
            <VisibilityStep isActive={isActive} onActiveChange={setIsActive} />
          )}

          {/* STEP 8: Preview */}
          {currentStep === "preview" && (
            <PreviewStep
              titulo={titulo}
              description={description}
              price={price}
              priceType={priceType}
              category={category}
              subcategory={subcategory}
              condition={condition}
              locationName={activeLocationName || ""}
              photoPreviews={photoPreviews}
              details={details}
              phone={contactPhone}
              whatsapp={contactWhatsapp}
            />
          )}
        </motion.div>
      </AnimatePresence>

      <CreateBottomActions
        currentStep={currentStep}
        currentStepIndex={currentStepIndex}
        publishing={publishing}
        uploadingImages={uploadingImages}
        onEdit={() => setCurrentStep("info")}
        onPublish={handlePublish}
        onPrevious={goPrev}
        onNext={goNext}
      />
    </div>
  );
}
