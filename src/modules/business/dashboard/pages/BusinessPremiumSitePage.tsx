import { useRef, useState } from "react";
import { Link2, QrCode, Globe, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { QrImageGenerator } from "@/core/qr";
import { useBusinessDashboardContext } from "@/modules/business/dashboard/businessDashboardContext";
import { isLaunchSurfaceEnabled } from "@/app/config/launchScope";
import {
  openSafeUrlInNewTab,
  resolveSafeRedirectUrl,
} from "@/shared/utils/safeRedirect";

export default function BusinessPremiumSitePage() {
  const { businessId, business, premiumUrl, publicUrl, entitlements } =
    useBusinessDashboardContext();
  // A shell troca de empresa sem remontar esta tela: cada pendente tem dono
  // (objeto por chamada), senao o QR/copia da empresa A desabilita o botao
  // da B, baixa/anuncia no contexto dela e o finally libera a acao da outra.
  const [qrOwner, setQrOwner] = useState<{ businessId: string } | null>(null);
  const [copyOwner, setCopyOwner] = useState<{ businessId: string } | null>(
    null,
  );
  const isGeneratingQr = qrOwner?.businessId === businessId;
  const isCopying = copyOwner?.businessId === businessId;
  const currentBusinessIdRef = useRef(businessId);
  currentBusinessIdRef.current = businessId;

  const isPremiumEnabled = Boolean(premiumUrl && entitlements.canUseShortPremiumLink);
  const showBilling = isLaunchSurfaceEnabled("billing");

  const getAbsolutePremiumUrl = (): string | null => {
    if (!premiumUrl || typeof window === "undefined") return null;

    const safeUrl = resolveSafeRedirectUrl(premiumUrl, {
      allowRelative: true,
      allowedOrigins: [window.location.origin],
      context: "business-premium-site",
    });
    if (!safeUrl) return null;

    return new URL(safeUrl, window.location.origin).toString();
  };

  const handlePreview = () => {
    const url = getAbsolutePremiumUrl();
    if (!url || typeof window === "undefined") return;

    openSafeUrlInNewTab(url, {
      allowRelative: false,
      allowedOrigins: [window.location.origin],
      context: "business-premium-preview",
    });
  };

  const handleGenerateQr = async () => {
    const url = getAbsolutePremiumUrl();
    if (!url || isGeneratingQr) return;

    const pending = { businessId };
    const slug = business.slug;
    setQrOwner(pending);
    try {
      const dataUrl = await QrImageGenerator.generatePNG(url, {
        size: 1000,
        margin: 4,
        errorCorrectionLevel: "H",
      });
      // Trocou de empresa em voo: nao baixa o QR da A na tela da B.
      if (currentBusinessIdRef.current !== pending.businessId) return;
      QrImageGenerator.downloadImage(dataUrl, `qr-${slug || "empresa"}.png`);
      toast.success("QR Code gerado e baixado.");
    } catch {
      if (currentBusinessIdRef.current === pending.businessId) {
        toast.error("Não foi possível gerar o QR Code.");
      }
    } finally {
      setQrOwner((current) => (current === pending ? null : current));
    }
  };

  const handleCopy = async () => {
    const url = getAbsolutePremiumUrl();
    if (!url || isCopying) return;

    const pending = { businessId };
    setCopyOwner(pending);
    try {
      await QrImageGenerator.copyToClipboard(url);
      if (currentBusinessIdRef.current === pending.businessId) {
        toast.success("Link curto copiado.");
      }
    } catch {
      if (currentBusinessIdRef.current === pending.businessId) {
        toast.error("Não foi possível copiar o link.");
      }
    } finally {
      setCopyOwner((current) => (current === pending ? null : current));
    }
  };

  if (!isPremiumEnabled && !showBilling) {
    return (
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Link premium da empresa</CardTitle>
            <CardDescription>
              Este recurso não está habilitado para esta empresa no lançamento atual.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="rounded-md border p-3 text-sm">
              <p className="font-medium">Página pública comum</p>
              <p className="text-muted-foreground">
                {publicUrl || "Não disponível"}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Link premium da empresa</CardTitle>
          <CardDescription>
            Gestão do mini-site em /p/:slug, independente da vertical.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center gap-2">
            <Badge variant={isPremiumEnabled ? "default" : "outline"}>
              {isPremiumEnabled ? "Ativo" : "Bloqueado pelo plano"}
            </Badge>
            <span className="text-sm text-muted-foreground">
              Slug: {business.slug || "não definido"}
            </span>
          </div>
          <div className="rounded-md border p-3 text-sm">
            <p className="font-medium">Mini-site</p>
            <p className="text-muted-foreground">
              {premiumUrl || "Não disponível no plano atual"}
            </p>
          </div>
          <div className="rounded-md border p-3 text-sm">
            <p className="font-medium">Página pública comum</p>
            <p className="text-muted-foreground">
              {publicUrl || "Não disponível"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-2"
              disabled={!isPremiumEnabled}
              onClick={handlePreview}
            >
              <Globe className="h-4 w-4" />
              Preview do mini-site
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-2"
              disabled={!isPremiumEnabled || isGeneratingQr}
              onClick={() => void handleGenerateQr()}
            >
              {isGeneratingQr ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <QrCode className="h-4 w-4" />
              )}
              {isGeneratingQr ? "Gerando..." : "Gerar QR Code"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-2"
              disabled={!isPremiumEnabled || isCopying}
              onClick={() => void handleCopy()}
            >
              <Link2 className="h-4 w-4" />
              Copiar link curto
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
