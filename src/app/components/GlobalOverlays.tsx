import { lazy, Suspense } from "react";
import { ConsentAwareVercelAnalytics } from "@/app/components/privacy/ConsentAwareVercelAnalytics";
import { ConsentBanner } from "@/app/components/privacy/ConsentBanner";
import {
  OfflineBanner,
  OfflineIndicator,
} from "@/shared/components/offline/OfflineIndicator";
import { Toaster } from "@/shared/components/ui/toaster";
import { Toaster as Sonner } from "@/shared/components/ui/sonner";

// Lazy: o menu (dropdown + preferencias) fica fora do bundle critico;
// o GlobalOverlays ja e lazy nos dois shells, publico e completo.
const AccessibilityMenu = lazy(() =>
  import("@/shared/components/accessibility/AccessibilityMenu").then(
    (module) => ({ default: module.AccessibilityMenu }),
  ),
);

export function GlobalOverlays() {
  return (
    <>
      <Toaster />
      <Sonner />
      <OfflineIndicator />
      <OfflineBanner />
      <ConsentBanner />
      <ConsentAwareVercelAnalytics />
      <Suspense fallback={null}>
        <AccessibilityMenu />
      </Suspense>
    </>
  );
}
