import type { ChangeEvent } from "react";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodV3FormResolver } from "@/shared/validation/zodV3FormResolver";
import { useNavigate, useOutletContext } from "react-router-dom";
import {
  ArrowLeft,
  Upload,
  Loader2,
  CalendarIcon,
  MapPin,
  Search,
  HeartHandshake,
} from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Textarea } from "@/shared/components/ui/textarea";
import { Label } from "@/shared/components/ui/label";
import { useAppUrls } from "@/core/routing/hooks"; // ✅ SSOT URLs
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { Calendar } from "@/shared/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/components/ui/popover";
import { useToast } from "@/shared/hooks/use-toast";
import { lostFoundService } from "@/core/community-lost-found/services";
import { MEDIA_PRESET_CLIENT_CONFIG } from "@/core/media/config/mediaPresets";
import { useSessionContext } from "@/core/session";
import {
  useCityLocalities,
  type LocationOption,
} from "@/core/location/hooks/useLocationCascade";
import { LocationType } from "@/core/location/types";
import { CascadeLevelError } from "@/core/location/components/CascadeLevelError";
import { useUserTerritory } from "@/core/location/hooks/useUserTerritory";
import {
  CommunityPortalGate,
  useCommunityAccess,
} from "@/core/community-experience/access";
import type { TerritorialLayoutContext } from "@/core/routing/components/TerritorialLayout";
import { resolveCommunityRouteDefaultLocationId } from "@/core/community-experience/utils/communityRouteTerritory";
import { cn } from "@/shared/utils/cn";
import { format } from "date-fns";
import { ptBR } from "@/shared/utils/dateLocale";
import { InlineFieldError } from "@/shared/components/ui/InlineFieldError";
import {
  LOST_FOUND_CATEGORY_OPTIONS,
  NovoAchadoPerdidoSchema,
  type NovoAchadoPerdidoInput,
} from "@/shared/validation/schemas/lostfound.schema";

type TerritorySelectOption = Pick<LocationOption, "id" | "name" | "type">;

const LazyLocationPickerSheet = lazy(() =>
  import("@/core/maps/components/LocationPickerSheet").then((module) => ({
    default: module.LocationPickerSheet,
  })),
);

export default function NovoAchadoPerdidoPage() {
  const navigate = useNavigate();
  const appUrls = useAppUrls(); // ✅ SSOT URLs
  const { toast } = useToast();
  const { user, activeProfile } = useSessionContext();
  const territorialContext =
    useOutletContext<TerritorialLayoutContext | null>() ?? null;
  const {
    homeDistrict,
    homeCity,
    hasHome,
    loading: territoryLoading,
  } = useUserTerritory();
  const resolved = useMemo(
    () =>
      territorialContext?.resolved ??
      (homeDistrict
        ? ({ kind: "location", location: homeDistrict } as const)
        : homeCity
          ? ({ kind: "location", location: homeCity } as const)
          : null),
    [homeCity, homeDistrict, territorialContext?.resolved],
  );
  const activeMemberIds = useMemo(
    () => territorialContext?.activeMemberIds ?? [],
    [territorialContext?.activeMemberIds],
  );
  const communityAccess = useCommunityAccess({
    resolved,
    activeMemberIds,
  });
  const routeLocationId = useMemo(
    () => resolveCommunityRouteDefaultLocationId(resolved, activeMemberIds),
    [activeMemberIds, resolved],
  );
  const { localities, loadingLocalities, localitiesError, retryLocalities } =
    useCityLocalities(homeCity?.id ?? null);
  const [loading, setLoading] = useState(false);
  const [photoPreview, setFotoPreview] = useState<string | null>(null);
  const [photoFile, setFotoFile] = useState<File | null>(null);
  const [locationPickerOpen, setLocationPickerOpen] = useState(false);

  const {
    register,
    handleSubmit,
    control,
    watch,
    setValue,
    formState: { errors },
  } = useForm<NovoAchadoPerdidoInput>({
    resolver: zodV3FormResolver<NovoAchadoPerdidoInput>(NovoAchadoPerdidoSchema),
    mode: "onBlur",
    defaultValues: {
      tipo: undefined,
      category: undefined,
      titulo: "",
      description: "",
      neighborhood: "",
      location_id: undefined,
      localizacaoAprox: "",
      dateOcorrido: new Date(),
      latitude: null,
      longitude: null,
    },
  });

  const watchTipo = watch("tipo");
  const watchLatitude = watch("latitude");
  const watchLongitude = watch("longitude");
  const selectedLocationId = watch("location_id");
  const routeLocationOption = useMemo<TerritorySelectOption | null>(() => {
    if (!routeLocationId) return null;
    if (resolved?.kind === "location") {
      const routeLocationType =
        "type" in resolved.location
          ? resolved.location.type
          : homeCity?.id === routeLocationId
            ? LocationType.CITY
            : LocationType.NEIGHBORHOOD;

      return {
        id: routeLocationId,
        name:
          resolved.location.name ??
          homeDistrict?.name ??
          homeCity?.name ??
          "Area da comunidade",
        type: routeLocationType,
      };
    }

    return {
      id: routeLocationId,
      name: "Area da comunidade",
      type: LocationType.NEIGHBORHOOD,
    };
  }, [
    homeCity?.id,
    homeCity?.name,
    homeDistrict?.name,
    resolved,
    routeLocationId,
  ]);

  const territoryOptions = useMemo<TerritorySelectOption[]>(() => {
    const options = localities.map(({ id, name, type }) => ({
      id,
      name,
      type,
    }));

    if (
      routeLocationOption &&
      !options.some((option) => option.id === routeLocationOption.id)
    ) {
      options.unshift(routeLocationOption);
    }

    if (
      homeDistrict &&
      !options.some((option) => option.id === homeDistrict.id)
    ) {
      options.unshift({
        id: homeDistrict.id,
        name: homeDistrict.name,
        type: LocationType.NEIGHBORHOOD,
      });
    }

    return options;
  }, [homeDistrict, localities, routeLocationOption]);

  const selectedTerritoryName = useMemo(() => {
    return (
      territoryOptions.find((option) => option.id === selectedLocationId)
        ?.name ??
      routeLocationOption?.name ??
      homeDistrict?.name ??
      homeCity?.name ??
      "sua região"
    );
  }, [
    homeCity?.name,
    homeDistrict?.name,
    routeLocationOption?.name,
    selectedLocationId,
    territoryOptions,
  ]);

  useEffect(() => {
    if (selectedLocationId) return;
    if (routeLocationOption) {
      setValue("location_id", routeLocationOption.id, { shouldValidate: true });
      setValue("neighborhood", routeLocationOption.name, {
        shouldValidate: false,
      });
      return;
    }

    if (homeDistrict?.id) {
      setValue("location_id", homeDistrict.id, { shouldValidate: true });
      setValue("neighborhood", homeDistrict.name, { shouldValidate: false });
      return;
    }

    if (territoryOptions.length === 1) {
      const [onlyOption] = territoryOptions;
      setValue("location_id", onlyOption.id, { shouldValidate: true });
      setValue("neighborhood", onlyOption.name, { shouldValidate: false });
    }
  }, [
    homeDistrict?.id,
    homeDistrict?.name,
    routeLocationOption,
    selectedLocationId,
    setValue,
    territoryOptions,
  ]);

  const handleFotoChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      // Teto antes da leitura: o preview le o arquivo inteiro em memoria,
      // entao o limite do preset vale ja na selecao, nao so no upload.
      const maxBytes = MEDIA_PRESET_CLIENT_CONFIG.post_image.maxSourceBytes;
      if (file.size > maxBytes) {
        toast({
          title: "Foto muito grande",
          description: `Maximo: ${maxBytes / 1024 / 1024}MB`,
          variant: "destructive",
        });
        return;
      }
      setFotoFile(file);
      const reader = new FileReader();
      reader.onloadend = () => setFotoPreview(reader.result as string);
      reader.readAsDataURL(file);
    }
  };

  const onValid = async (data: NovoAchadoPerdidoInput) => {
    if (localitiesError) {
      toast({
        title: "Não foi possível carregar os bairros desta cidade.",
        description: "Tente novamente antes de publicar.",
        variant: "destructive",
      });
      return;
    }

    if (!communityAccess.can.create_post) {
      toast({
        title: "Publicar exige participacao ativa nesta comunidade.",
        variant: "destructive",
      });
      return;
    }

    if (!user) {
      toast({ title: "Faça login para publicar", variant: "destructive" });
      navigate(appUrls.auth.login); // ✅ SSOT
      return;
    }

    if (!activeProfile) {
      toast({
        title: "Selecione um perfil ativo para publicar",
        variant: "destructive",
      });
      return;
    }

    if (
      !routeLocationId &&
      (!hasHome || (!homeDistrict?.id && !homeCity?.id))
    ) {
      toast({
        title: "Escolha seu território antes de publicar",
        variant: "destructive",
      });
      navigate(appUrls.community.feed);
      return;
    }

    const publicationLocationId =
      data.location_id ??
      routeLocationId ??
      homeDistrict?.id ??
      homeCity?.id ??
      null;

    if (!publicationLocationId) {
      toast({
        title: "Selecione o bairro ou região do item",
        variant: "destructive",
      });
      return;
    }

    if (territoryOptions.length > 0 && !data.location_id) {
      toast({
        title: "Selecione o bairro ou região do item",
        variant: "destructive",
      });
      return;
    }

    setLoading(true);
    try {
      // ✅ SSOT: Usar LostFoundService para criar post
      const result = await lostFoundService.createPostWithImage(
        {
          tipo: data.tipo === "encontrado" ? "achado" : data.tipo,
          categoria: data.category,
          titulo: data.titulo.trim(),
          descricao: data.description?.trim() ?? "",
          local_perdido: data.localizacaoAprox?.trim() ?? "",
          data_perdido: format(data.dateOcorrido, "yyyy-MM-dd"),
          location_id: publicationLocationId,
        },
        activeProfile.id,
        photoFile,
      );

      if (!result) throw new Error("Erro ao criar post");
      toast({ title: "Publicação criada!" });
      navigate(appUrls.community.lostAndFoundDetail(result.id));
    } catch {
      toast({ title: "Erro ao publicar", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  if (communityAccess.isLoading || territoryLoading) {
    return (
      <div className="min-h-screen bg-[#12181B] flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-teal-400" />
      </div>
    );
  }

  if (!communityAccess.can.create_post) {
    return (
      <div className="min-h-screen bg-[#12181B] text-white">
        <CommunityPortalGate
          resolved={resolved}
          activeMemberIds={activeMemberIds}
          action="create_post"
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col pb-24">
      <div className="flex items-center gap-3 px-4 py-3 border-b sticky top-0 bg-background z-10">
        <button
          onClick={() => navigate(-1)}
          className="h-9 w-9 rounded-full bg-secondary flex items-center justify-center"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1 className="text-lg font-bold font-display">Publicar item</h1>
      </div>

      <form onSubmit={handleSubmit(onValid)} className="px-4 py-4 space-y-4">
        {/* Tipo */}
        <div className="space-y-2">
          <Label>O que aconteceu? *</Label>
          <Controller
            name="tipo"
            control={control}
            render={({ field }) => (
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => field.onChange("perdido")}
                  className={cn(
                    "flex flex-col items-center gap-2 p-4 rounded-xl border-2 transition-all",
                    field.value === "perdido"
                      ? "border-destructive bg-destructive/5"
                      : "border-border bg-card hover:bg-secondary/50",
                  )}
                >
                  <Search className="h-7 w-7" aria-hidden="true" />
                  <span className="text-sm font-bold">Perdi algo</span>
                  <span className="text-[10px] text-muted-foreground">
                    Preciso de ajuda para encontrar
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => field.onChange("encontrado")}
                  className={cn(
                    "flex flex-col items-center gap-2 p-4 rounded-xl border-2 transition-all",
                    field.value === "encontrado"
                      ? "border-success bg-success/5"
                      : "border-border bg-card hover:bg-secondary/50",
                  )}
                >
                  <HeartHandshake className="h-7 w-7" aria-hidden="true" />
                  <span className="text-sm font-bold">Encontrei algo</span>
                  <span className="text-[10px] text-muted-foreground">
                    Quero devolver ao dono
                  </span>
                </button>
              </div>
            )}
          />
          <InlineFieldError message={errors.tipo?.message} />
        </div>

        {/* Categoria */}
        <div className="space-y-2">
          <Label>Categoria do item *</Label>
          <Controller
            name="category"
            control={control}
            render={({ field }) => (
              <div className="grid grid-cols-2 gap-2">
                {LOST_FOUND_CATEGORY_OPTIONS.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => field.onChange(cat.id)}
                    className={cn(
                      "flex items-center gap-2 px-3 py-2 rounded-xl border text-left transition-all text-sm",
                      field.value === cat.id
                        ? "bg-primary/10 border-primary"
                        : "bg-card border-border hover:bg-secondary/50",
                    )}
                  >
                    <span className="font-medium text-xs">
                      {cat.createLabel}
                    </span>
                  </button>
                ))}
              </div>
            )}
          />
          <InlineFieldError message={errors.category?.message} />
        </div>

        {/* Foto */}
        <div className="flex flex-col items-center gap-2">
          <Label>Foto (opcional)</Label>
          <label className="cursor-pointer w-full">
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="hidden"
              onChange={handleFotoChange}
            />
            {photoPreview ? (
              <img
                src={photoPreview}
                alt="Preview"
                className="w-full h-40 rounded-xl object-cover border-2 border-dashed border-primary"
              />
            ) : (
              <div className="w-full h-32 rounded-xl bg-secondary border-2 border-dashed border-muted-foreground flex flex-col items-center justify-center">
                <Upload className="h-6 w-6 text-muted-foreground" />
                <span className="text-xs text-muted-foreground mt-1">
                  Toque para adicionar foto
                </span>
              </div>
            )}
          </label>
        </div>

        {/* Título */}
        <div className="space-y-1.5">
          <Label>Título *</Label>
          <Input
            {...register("titulo")}
            placeholder={`Ex: Chave perdida em ${selectedTerritoryName}`}
            maxLength={150}
          />
          <InlineFieldError message={errors.titulo?.message} />
        </div>

        {/* Descrição */}
        <div className="space-y-1.5">
          <Label>Descrição</Label>
          <Textarea
            {...register("description")}
            placeholder="Descreva o item com detalhes úteis: cor, tamanho, marca, características e como reconhecer."
            rows={3}
            maxLength={1000}
          />
          <InlineFieldError message={errors.description?.message} />
        </div>

        {/* Território */}
        <div className="space-y-1.5">
          <Label>Bairro ou região</Label>
          <Controller
            name="location_id"
            control={control}
            render={({ field }) => (
              <Select
                value={field.value ?? ""}
                onValueChange={(value) => {
                  field.onChange(value);
                  const selected = territoryOptions.find(
                    (option) => option.id === value,
                  );
                  setValue("neighborhood", selected?.name ?? "", {
                    shouldValidate: false,
                  });
                }}
                disabled={
                  territoryLoading ||
                  loadingLocalities ||
                  Boolean(localitiesError) ||
                  territoryOptions.length === 0
                }
              >
                <SelectTrigger>
                  <SelectValue
                    placeholder={
                      loadingLocalities
                        ? "Carregando bairros e regiões..."
                        : "Selecione o bairro ou região"
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {territoryOptions.map((territory) => (
                    <SelectItem key={territory.id} value={territory.id}>
                      {territory.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
          {localitiesError && (
            <CascadeLevelError message={localitiesError} onRetry={retryLocalities} />
          )}
          {territoryOptions.length === 0 && !loadingLocalities && !localitiesError && (
            <p className="text-xs text-muted-foreground">
              Não há bairros/regiões carregados para{" "}
              {homeCity?.name ?? "sua cidade"}. A publicação será vinculada ao
              território residencial disponível.
            </p>
          )}
          <InlineFieldError message={errors.location_id?.message} />
        </div>

        {/* Localização aprox */}
        <div className="space-y-1.5">
          <Label>Localização aproximada</Label>
          <Input
            {...register("localizacaoAprox")}
            placeholder="Ex: perto da praça, ponto de ônibus, escola ou comércio de referência"
          />
        </div>

        {/* Localização Exata no Mapa */}
        <div className="space-y-2">
          <Label>Localização Exata (Opcional)</Label>
          <p className="text-xs text-muted-foreground mb-2">
            Marque no mapa o ponto exato onde{" "}
            {watchTipo === "perdido" ? "perdeu" : "encontrou"} o item. Isso
            ajuda outras pessoas a localizarem melhor.
          </p>
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={() => setLocationPickerOpen(true)}
          >
            <MapPin className="h-4 w-4 mr-2" />
            {watchLatitude && watchLongitude
              ? `Localização marcada (${watchLatitude.toFixed(4)}, ${watchLongitude.toFixed(4)})`
              : "Marcar no Mapa"}
          </Button>
          {watchLatitude && watchLongitude && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-full text-xs"
              onClick={() => {
                setValue("latitude", null);
                setValue("longitude", null);
              }}
            >
              Remover localização
            </Button>
          )}
        </div>

        {/* Data */}
        <div className="space-y-1.5">
          <Label>Data do ocorrido *</Label>
          <Controller
            name="dateOcorrido"
            control={control}
            render={({ field }) => (
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className="w-full justify-start text-left font-normal"
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {field.value
                      ? format(field.value, "dd 'de' MMMM 'de' yyyy", {
                          locale: ptBR,
                        })
                      : "Selecione a data"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={field.value}
                    onSelect={field.onChange}
                    disabled={(d) => d > new Date()}
                    initialFocus
                    className={cn("p-3 pointer-events-auto")}
                  />
                </PopoverContent>
              </Popover>
            )}
          />
          <InlineFieldError message={errors.dateOcorrido?.message} />
        </div>

        <Button
          type="submit"
          className="w-full"
          disabled={loading || territoryLoading || loadingLocalities || Boolean(localitiesError)}
        >
          {loading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
          Publicar
        </Button>
      </form>

      {locationPickerOpen && (
        <Suspense fallback={null}>
          <LazyLocationPickerSheet
            open={locationPickerOpen}
            onOpenChange={setLocationPickerOpen}
            initialLat={watchLatitude || undefined}
            initialLng={watchLongitude || undefined}
            onConfirm={(lat, lng) => {
              setValue("latitude", lat);
              setValue("longitude", lng);
              setLocationPickerOpen(false);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
