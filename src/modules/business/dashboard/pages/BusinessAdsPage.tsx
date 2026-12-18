import { FormEvent, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock, Megaphone, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Textarea } from "@/shared/components/ui/textarea";
import {
  AdCampaignRequestService,
  type AdCampaignTerritoryType,
} from "@/core/business/promotions/services/AdCampaignRequestService";
import type { AdPlacementKey } from "@/core/business/promotions";
import { DELIVERABLE_AD_PLACEMENT_KEYS } from "@/core/business/promotions/config/adPlacements";
import { businessManagementRoutes } from "@/core/business/utils/businessManagementRoutes";
import { useBusinessDashboardContext } from "@/modules/business/dashboard/businessDashboardContext";
import { formatBrl } from "@/shared/utils/currency";
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";
import { parseBrlInput } from "@/shared/utils/currency";
import {
  formatCampaignDate,
  todayInputValue,
  validateAdWindow,
} from "./businessAdsForm";
import {
  CAMPAIGN_PLACEMENT_OPTIONS,
  getCampaignBillingLabel,
  getCampaignPlacementLabel,
  getCampaignReviewLabel,
  getCampaignStatusLabel,
} from "../presentation/campaignPresentation";

interface AdsFormState {
  title: string;
  description: string;
  ctaLabel: string;
  ctaUrl: string;
  imageUrl: string;
  placementKey: AdPlacementKey;
  startsAt: string;
  endsAt: string;
  budgetTotal: string;
}


/**
 * Tipo do território vem de locations.type (SSOT), nunca do
 * geographic_path: bairro e district ocupam o mesmo 4º segmento
 * (/br/:uf/:cidade/:bairro), então inferir do path rotulava todo
 * bairro como district — e path curto/malformado virava "city"
 * inventado, com target que a entrega nunca casa. Tipo fora do
 * contrato de campanha (state/country/desconhecido) é null:
 * bloqueia a solicitação em vez de inventar escopo.
 */
function resolveTerritoryType(
  locationType: string | null | undefined,
): AdCampaignTerritoryType | null {
  return locationType === "city" ||
    locationType === "district" ||
    locationType === "neighborhood"
    ? locationType
    : null;
}

function trimForInput(value: string | null | undefined, maxLength: number): string {
  return (value ?? "").trim().slice(0, maxLength);
}

function safeDefaultImageUrl(value: string | null | undefined): string {
  const trimmed = value?.trim();
  return trimmed && /^https?:\/\//.test(trimmed) ? trimmed : "";
}

function buildInitialForm(
  businessName: string,
  businessDescription: string | null | undefined,
  publicUrl: string | null,
  imageUrl: string | null | undefined,
): AdsFormState {
  return {
    title: trimForInput(`Conheca ${businessName}`, 90),
    description: trimForInput(businessDescription, 220),
    ctaLabel: "Ver empresa",
    ctaUrl: publicUrl ?? "",
    imageUrl: safeDefaultImageUrl(imageUrl),
    placementKey: "sidebar_widget",
    startsAt: todayInputValue(),
    endsAt: "",
    budgetTotal: "",
  };
}

/**
 * Orçamento opcional no formato PT-BR do SSOT de moeda
 * ("1.234,56"). Texto preenchido que não parseia, ou negativo,
 * é erro do formulário — nunca vira null silencioso (campanha
 * sem orçamento que o gestor achou ter definido) nem chega ao RPC.
 */
function parseBudget(value: string): { budget: number | null; error: string | null } {
  if (!value.trim()) return { budget: null, error: null };
  const parsed = parseBrlInput(value);
  if (parsed === null || parsed < 0) {
    return {
      budget: null,
      error: "Informe um orçamento válido, como 250,00 ou 1.234,56.",
    };
  }
  return { budget: parsed, error: null };
}

export default function BusinessAdsPage() {
  // O Outlet da Central não remonta ao trocar de empresa na mesma rota:
  // o estado local é amarrado à empresa dona dentro do conteúdo
  // (formState.ownerBusinessId + snapshot da mutação), sem remontar —
  // remontar perderia a edição da empresa atual quando a solicitação
  // da anterior resolvesse.
  return <BusinessAdsPageContent />;
}

function BusinessAdsPageContent() {
  const { businessId, business, publicUrl } = useBusinessDashboardContext();
  const queryClient = useQueryClient();
  const ownerBusinessId = business.business_data_id ?? business.id;
  const territoryType = resolveTerritoryType(business.location?.type);
  const initialForm = useMemo(
    () =>
      buildInitialForm(
        business.name,
        business.description,
        publicUrl,
        business.banner_url ?? business.logo_url,
      ),
    [business.name, business.description, publicUrl, business.banner_url, business.logo_url],
  );
  // A shell renderiza o Outlet sem key: trocar de empresa mantém esta página
  // montada. O formulário é chaveado pela empresa dona — sem isso, título,
  // descrição, CTA e imagem da empresa anterior eram enviados como campanha
  // da empresa atual.
  const [formState, setFormState] = useState<{
    ownerBusinessId: string;
    form: AdsFormState;
  }>(() => ({ ownerBusinessId, form: initialForm }));
  const form = formState.ownerBusinessId === ownerBusinessId ? formState.form : initialForm;
  // Dono atual p/ callbacks assíncronos: o onSuccess da mutação pode
  // fechar sobre o dono do submit (A) já com a tela na empresa B.
  const ownerBusinessIdRef = useRef(ownerBusinessId);
  ownerBusinessIdRef.current = ownerBusinessId;
  const setForm = (next: AdsFormState) => setFormState({ ownerBusinessId, form: next });
  const canRequestCampaign = Boolean(business.location_id && territoryType);

  const campaignsQuery = useQuery({
    queryKey: ["business-ad-campaigns", ownerBusinessId],
    queryFn: () => AdCampaignRequestService.listBusinessCampaigns(ownerBusinessId),
    enabled: Boolean(ownerBusinessId),
  });

  // A solicitação é um snapshot da empresa dona no submit (variables): a
  // shell mantém a página montada ao trocar de empresa, e a resposta pode
  // chegar já no contexto de outra empresa. Sem o snapshot, o sucesso da
  // empresa A resetava o formulário editado da B e invalidava a lista da
  // B — a lista da A seguia velha e a edição da B sumia sem aviso.
  const requestMutation = useMutation({
    mutationFn: (input: Parameters<typeof AdCampaignRequestService.requestBusinessCampaign>[0]) =>
      AdCampaignRequestService.requestBusinessCampaign(input),
    onSuccess: async (_campaignId, input) => {
      toast.success("Anuncio enviado para revisao.");
      if (input.ownerBusinessId === ownerBusinessIdRef.current) {
        setForm(initialForm);
      }
      await queryClient.invalidateQueries({
        queryKey: ["business-ad-campaigns", input.ownerBusinessId],
      });
    },
    onError: (error) => {
      toast.error(getFriendlyErrorMessage(error, "Nao foi possivel solicitar anuncio."));
    },
  });

  function updateForm<K extends keyof AdsFormState>(key: K, value: AdsFormState[K]) {
    setForm({ ...form, [key]: value });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canRequestCampaign) {
      toast.error(
        business.location_id
          ? "O territorio principal da empresa nao e um territorio de anuncio valido. Corrija o territorio antes de anunciar."
          : "Defina o territorio principal da empresa antes de anunciar.",
      );
      return;
    }
    if (requestMutation.isPending) return;
    const windowError = validateAdWindow(form.startsAt, form.endsAt);
    if (windowError) {
      toast.error(windowError);
      return;
    }
    const { budget: budgetTotal, error: budgetError } = parseBudget(form.budgetTotal);
    if (budgetError) {
      toast.error(budgetError);
      return;
    }
    requestMutation.mutate({
      ownerBusinessId,
      advertiserName: business.name,
      advertiserContact: business.email ?? business.whatsapp ?? business.phone ?? null,
      title: form.title,
      description: form.description,
      imageUrl: form.imageUrl || null,
      ctaLabel: form.ctaLabel || null,
      ctaUrl: form.ctaUrl || null,
      placementKey: form.placementKey,
      startsAt: form.startsAt,
      endsAt: form.endsAt || null,
      budgetTotal,
      territoryRefId: business.location_id ?? "",
      territoryType: territoryType as NonNullable<typeof territoryType>,
      targets:
        business.location_id && territoryType
          ? [{ locationId: business.location_id, targetScope: territoryType }]
          : [],
    });
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <Megaphone className="h-5 w-5 text-primary" />
            <CardTitle>Anuncios da empresa</CardTitle>
          </div>
          <CardDescription>
            Solicite destaque em superficies patrocinadas. A campanha entra em revisao antes de
            aparecer publicamente.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-3">
          <div className="flex items-center gap-2 rounded-md border p-3 text-sm">
            <ShieldCheck className="h-4 w-4 text-success" />
            <span>Publicacao somente apos aprovacao</span>
          </div>
          <div className="flex items-center gap-2 rounded-md border p-3 text-sm">
            <Clock className="h-4 w-4 text-warning" />
            <span>Janela de exibicao controlada</span>
          </div>
          <div className="flex items-center gap-2 rounded-md border p-3 text-sm">
            <Megaphone className="h-4 w-4 text-primary" />
            <span>Target por territorio canonico</span>
          </div>
        </CardContent>
      </Card>

      {!canRequestCampaign && (
        <Card className="border-warning/40">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
            <span>
              {business.location_id
                ? "O territorio principal da empresa nao e um territorio de anuncio valido (cidade, distrito ou bairro). Corrija o territorio para solicitar anuncio."
                : "Esta empresa precisa de um territorio principal para solicitar anuncio."}
            </span>
            <Link to={businessManagementRoutes.edit(businessId)}>
              <Button variant="outline" size="sm">
                Editar dados
              </Button>
            </Link>
          </CardContent>
        </Card>
      )}

      <form onSubmit={handleSubmit} className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <Card>
          <CardHeader>
            <CardTitle>Solicitar campanha</CardTitle>
            <CardDescription>
              O pedido fica pendente ate revisao, pagamento e ativacao operacional.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="ad-title">Titulo</Label>
              <Input
                id="ad-title"
                value={form.title}
                maxLength={90}
                onChange={(event) => updateForm("title", event.target.value)}
                required
              />
            </div>

            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="ad-description">Descricao</Label>
              <Textarea
                id="ad-description"
                value={form.description}
                maxLength={220}
                rows={4}
                onChange={(event) => updateForm("description", event.target.value)}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="ad-placement">Posicao</Label>
              <select
                id="ad-placement"
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={form.placementKey}
                onChange={(event) =>
                  updateForm("placementKey", event.target.value as AdPlacementKey)
                }
              >
                {CAMPAIGN_PLACEMENT_OPTIONS.filter(([value]) =>
                  (DELIVERABLE_AD_PLACEMENT_KEYS as readonly string[]).includes(value),
                ).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="ad-budget">Orcamento planejado</Label>
              <Input
                id="ad-budget"
                inputMode="decimal"
                value={form.budgetTotal}
                onChange={(event) => updateForm("budgetTotal", event.target.value)}
                placeholder="0,00"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="ad-start">Inicio</Label>
              <Input
                id="ad-start"
                type="date"
                value={form.startsAt}
                onChange={(event) => updateForm("startsAt", event.target.value)}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="ad-end">Fim</Label>
              <Input
                id="ad-end"
                type="date"
                value={form.endsAt}
                onChange={(event) => updateForm("endsAt", event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="ad-cta-label">Texto do CTA</Label>
              <Input
                id="ad-cta-label"
                value={form.ctaLabel}
                maxLength={36}
                onChange={(event) => updateForm("ctaLabel", event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="ad-cta-url">URL do CTA</Label>
              <Input
                id="ad-cta-url"
                value={form.ctaUrl}
                onChange={(event) => updateForm("ctaUrl", event.target.value)}
              />
            </div>

            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="ad-image">Imagem</Label>
              <Input
                id="ad-image"
                value={form.imageUrl}
                onChange={(event) => updateForm("imageUrl", event.target.value)}
              />
            </div>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Revisao</CardTitle>
              <CardDescription>{getCampaignPlacementLabel(form.placementKey)}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="rounded-md border p-3">
                <p className="text-sm font-semibold">{form.title || "Titulo do anuncio"}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {form.description || "Descricao do anuncio"}
                </p>
                {form.ctaLabel && (
                  <Badge variant="secondary" className="mt-3">
                    {form.ctaLabel}
                  </Badge>
                )}
              </div>
              <div className="space-y-1 text-xs text-muted-foreground">
                <p>Empresa: {business.name}</p>
                <p>
                  Territorio:{" "}
                  {business.location?.full_name ?? business.geographic_path ?? "Nao definido"}
                </p>
                <p>Status inicial: pendente de revisao</p>
              </div>
              <Button
                type="submit"
                className="w-full gap-2"
                disabled={!canRequestCampaign || requestMutation.isPending}
              >
                <Megaphone className="h-4 w-4" />
                {requestMutation.isPending ? "Enviando..." : "Solicitar anuncio"}
              </Button>
            </CardContent>
          </Card>
        </div>
      </form>

      <Card>
        <CardHeader>
          <CardTitle>Campanhas solicitadas</CardTitle>
          <CardDescription>Historico de campanhas vinculadas a esta empresa.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {campaignsQuery.isLoading && (
            <p role="status" className="text-sm text-muted-foreground">Carregando campanhas...</p>
          )}
          {campaignsQuery.error ? (
            <div role="alert" className="space-y-2">
              <p className="text-sm text-destructive">
                {getFriendlyErrorMessage(campaignsQuery.error, "Não foi possível carregar campanhas.")}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={campaignsQuery.isFetching}
                onClick={() => void campaignsQuery.refetch()}
              >
                Tentar novamente
              </Button>
            </div>
          ) : !campaignsQuery.isLoading && !campaignsQuery.data?.length ? (
            <p className="text-sm text-muted-foreground">Nenhuma campanha solicitada.</p>
          ) : null}
          {campaignsQuery.data?.map((campaign) => (
            <div
              key={campaign.id}
              className="flex flex-wrap items-start justify-between gap-3 rounded-md border p-3"
            >
              <div className="min-w-0 space-y-1">
                <p className="font-medium">{campaign.title}</p>
                <p className="text-sm text-muted-foreground">{campaign.description}</p>
                <p className="text-xs text-muted-foreground">
                  {getCampaignPlacementLabel(campaign.placement_key)} - inicio{" "}
                  {formatCampaignDate(campaign.starts_at, {
                    invalid: "Data não informada",
                  })}{" "}
                  - fim{" "}
                  {formatCampaignDate(campaign.ends_at, {
                    missing: "Sem data final",
                  })}{" "}
                  -{" "}
                  {typeof campaign.budget_total === "number" &&
                  Number.isFinite(campaign.budget_total) &&
                  campaign.budget_total >= 0
                    ? `Orcamento planejado: ${formatBrl(campaign.budget_total)}`
                    : "Sem orcamento planejado informado"}
                </p>
                {campaign.review_status === "rejected" && (
                  <p className="text-xs text-destructive">
                    {campaign.rejection_reason?.trim()
                      ? `Motivo da rejeição: ${campaign.rejection_reason.trim()}`
                      : "Motivo da rejeição não informado pela revisão."}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Badge variant={campaign.status === "active" ? "default" : "outline"}>
                  {getCampaignStatusLabel(campaign.status)}
                </Badge>
                <Badge variant="outline">{getCampaignReviewLabel(campaign.review_status)}</Badge>
                <Badge variant="secondary">{getCampaignBillingLabel(campaign.billing_status)}</Badge>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
