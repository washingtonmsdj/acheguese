/**
 * GastronomyShareDialog — Compartilhamento rico com QR Code
 *
 * Paridade com ShareBusinessDialog do módulo de empresas.
 */

import { Copy, Download, Facebook, MessageCircle } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { toast } from 'sonner';

import { Button } from '@/shared/components/ui/button';
import { openSafeExternalUrl } from '@/shared/utils/safeRedirect';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog';
import { Input } from '@/shared/components/ui/input';

// vendor-qr so baixa quando o dialogo de compartilhar abre; a pagina
// de detalhe nao paga o QR de quem nunca compartilha.
const QRCodeSVG = lazy(() =>
  import('qrcode.react').then((module) => ({ default: module.QRCodeSVG })),
);

interface GastronomyShareDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  businessName: string;
  businessDescription: string;
  businessUrl: string;
}

export function GastronomyShareDialog({
  open,
  onOpenChange,
  businessName,
  businessDescription,
  businessUrl,
}: GastronomyShareDialogProps) {
  const copyLink = async () => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard indisponível');
      }

      await navigator.clipboard.writeText(businessUrl);
      toast.success('Link copiado!');
    } catch {
      toast.error('Não foi possível copiar o link.');
    }
  };

  const shareWhatsApp = () => {
    const text = `Olha que legal! 🍽️\n\n*${businessName}*\n${businessDescription}\n\nConfira: ${businessUrl}`;
    openSafeExternalUrl(`https://wa.me/?text=${encodeURIComponent(text)}`, {
      context: "gastronomy-share-whatsapp",
    });
  };

  const shareFacebook = () => {
    openSafeExternalUrl(
      `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(businessUrl)}`,
      { context: "gastronomy-share-facebook" },
    );
  };

  const downloadQRCode = () => {
    const svg = document.getElementById('gastronomy-qr-code') as unknown as SVGElement | null;
    if (!svg) return;

    const svgData = new XMLSerializer().serializeToString(svg);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const img = new Image();

    img.onload = () => {
      canvas.width = img.width;
      canvas.height = img.height;
      ctx?.drawImage(img, 0, 0);
      const pngFile = canvas.toDataURL('image/png');
      const downloadLink = document.createElement('a');
      downloadLink.download = `qrcode-${businessName.toLowerCase().replace(/\s+/g, '-')}.png`;
      downloadLink.href = pngFile;
      downloadLink.click();
    };

    img.src = `data:image/svg+xml;base64,${btoa(svgData)}`;
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Compartilhar {businessName}</DialogTitle>
          <DialogDescription>
            Compartilhe este restaurante com seus amigos
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          {/* QR Code */}
          <div className="flex flex-col items-center gap-3">
            <Suspense
              fallback={
                <div
                  aria-hidden="true"
                  className="h-[160px] w-[160px] animate-pulse rounded bg-muted"
                />
              }
            >
              <QRCodeSVG
                id="gastronomy-qr-code"
                value={businessUrl}
                size={160}
                level="M"
                includeMargin
              />
            </Suspense>
            <Button variant="outline" size="sm" className="h-11" onClick={downloadQRCode}>
              <Download className="mr-2 h-4 w-4" />
              Baixar QR Code
            </Button>
          </div>

          {/* Link */}
          <div className="flex gap-2">
            <Input value={businessUrl} readOnly aria-label="Link para compartilhar" className="h-11 text-xs" />
            <Button variant="outline" size="icon" className="h-11 w-11" aria-label="Copiar link" onClick={copyLink}>
              <Copy className="h-4 w-4" />
            </Button>
          </div>

          {/* Redes sociais */}
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              onClick={shareWhatsApp}
              className="gap-2 border-[#25D366]/30 hover:bg-[#25D366]/10 hover:text-[#25D366]"
            >
              <MessageCircle className="h-4 w-4" />
              WhatsApp
            </Button>
            <Button
              variant="outline"
              onClick={shareFacebook}
              className="gap-2 border-[#1877F2]/30 hover:bg-[#1877F2]/10 hover:text-[#1877F2]"
            >
              <Facebook className="h-4 w-4" />
              Facebook
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
