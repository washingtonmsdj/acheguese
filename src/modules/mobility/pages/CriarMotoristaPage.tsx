import { useEffect, useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Car, Bike } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";
import { ActiveProfileBadge } from "@/core/profiles/components/ActiveProfileBadge";
import { useMultiProfileContext } from "@/core/profiles/contexts/multi-profile-runtime-context";
import { useSessionContext } from "@/core/session";
import { useMobilityUrls } from "@/core/mobility/hooks/useMobilityUrls";
import { DriverRegistrationForm } from "@/modules/mobility/components/driver/DriverRegistrationForm";
import { MobilityOperationalSeo } from "@/modules/mobility/components/MobilityOperationalSeo";
import { useDriverCreateMultiProfile } from "@/modules/mobility/hooks/useDriverCreateMultiProfile";

type DriverType = "motorista" | "motoboy";

interface CriarMotoristaPageProps {
  /** Quando a rota já define o papel; sem isso, vale `?type=`. */
  driverType?: DriverType;
}

export default function CriarMotoristaPage({
  driverType: routeDriverType,
}: CriarMotoristaPageProps = {}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const mobilityUrls = useMobilityUrls();
  const { refetch, setModuleContext, effectiveProfile } = useMultiProfileContext();
  const { profiles } = useSessionContext();

  const personalProfile = profiles.find((profile) => profile.profileType === "personal");

  // Detecta o tipo operacional com base no parametro da URL.
  const driverType: DriverType = useMemo(() => {
    if (routeDriverType) return routeDriverType;
    const typeParam = searchParams.get("type");
    return typeParam === "motoboy" ? "motoboy" : "motorista";
  }, [routeDriverType, searchParams]);

  // ✅ Configuração baseada no tipo
  const config = useMemo(() => {
    if (driverType === "motoboy") {
      return {
        title: "Cadastro de Motoboy",
        subtitle: "Cadastrando motoboy como",
        icon: Bike,
        iconColor: "text-primary",
        badgeText: "Entregas",
        badgeColor: "bg-primary/15 text-primary border-primary/20",
        bio: (city?: string) => city ? `Motoboy em ${city}` : "Motoboy cadastrado",
        capabilities: { can_do_delivery: true, can_do_rides: false },
        service: "entrega" as const,
        defaultVehicleType: "motorcycle" as const,
      };
    }
    
    return {
      title: "Cadastro de Motorista",
      subtitle: "Cadastrando motorista como",
      icon: Car,
      iconColor: "text-primary",
      badgeText: "Passageiros",
      badgeColor: "bg-primary/15 text-primary border-primary/20",
      bio: (city?: string) => city ? `Motorista em ${city}` : "Motorista cadastrado",
      capabilities: { can_do_delivery: false, can_do_rides: true },
      service: "passageiro" as const,
      defaultVehicleType: "car" as const,
    };
  }, [driverType]);

  useEffect(() => {
    setModuleContext("driver");
    return () => setModuleContext(null);
  }, [setModuleContext]);

  const { createDriver, isLoading } = useDriverCreateMultiProfile({
    // O aviso de sucesso é do próprio hook: cadastro enviado, ainda em
    // análise. O perfil só opera depois que os documentos são conferidos.
    onSuccess: async () => {
      await refetch();
      await queryClient.invalidateQueries({
        queryKey: ["driver-profile-identity"],
      });
      navigate(mobilityUrls[driverType].home);
    },
  });

  const handleSubmit = (
    input: Parameters<typeof createDriver>[0],
    documents: Parameters<typeof createDriver>[1],
  ) => {
    // Adicionar capacidades baseadas no tipo. Os documentos (CNH/CRLV)
    // seguem junto: sem repassá-los o perfil era criado e o sucesso
    // anunciado sem upload nem solicitação de verificação.
    const enhancedInput = {
      ...input,
      bio: config.bio(input.city),
      capabilities: config.capabilities,
    };
    createDriver(enhancedInput, documents);
  };

  return (
    <div className="min-h-screen bg-background">
      <MobilityOperationalSeo />
      <header className="sticky top-0 z-50 border-b bg-card/80 backdrop-blur-lg">
        <div className="flex items-center justify-between px-4 py-3">
          <button
            onClick={() => navigate(mobilityUrls.home)}
            className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-sm font-semibold">{config.title}</h1>
            <Badge variant="outline" className={config.badgeColor}>
              {config.badgeText}
            </Badge>
          </div>
          <div className="w-6" />
        </div>
      </header>

      <div className="mx-auto max-w-2xl px-4 py-6">
        {effectiveProfile ? (
          <ActiveProfileBadge
            profile={effectiveProfile}
            action={config.subtitle}
            className="mb-4"
          />
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <config.icon className={`h-5 w-5 ${config.iconColor}`} />
              {config.title}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <DriverRegistrationForm
              service={config.service}
              defaultValues={{
                name: personalProfile?.displayName || personalProfile?.name,
                city: personalProfile?.city,
                avatarUrl: personalProfile?.avatarUrl,
                state: personalProfile?.state,
                vehicleType: config.defaultVehicleType,
              }}
              loading={isLoading}
              submitLabel={isLoading ? "Criando perfil..." : "Enviar cadastro"}
              onSubmit={handleSubmit}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}


