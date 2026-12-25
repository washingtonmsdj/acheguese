import { useEffect, useRef, useState } from "react";
import { Wifi, WifiOff } from "lucide-react";

const RESTORED_NOTICE_MS = 3000;

function isNavigatorOnline(): boolean {
  return typeof navigator === "undefined" ? true : navigator.onLine;
}

/**
 * Aviso de conexão: fica enquanto não há internet e confirma, por instantes,
 * quando ela volta.
 */
export function OfflineIndicator() {
  const [isOnline, setIsOnline] = useState(isNavigatorOnline);
  const [visible, setVisible] = useState(() => !isNavigatorOnline());
  const hideTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const clearHideTimeout = () => {
      if (hideTimeoutRef.current) clearTimeout(hideTimeoutRef.current);
      hideTimeoutRef.current = null;
    };
    const handleOnline = () => {
      clearHideTimeout();
      setIsOnline(true);
      setVisible(true);
      hideTimeoutRef.current = setTimeout(
        () => setVisible(false),
        RESTORED_NOTICE_MS,
      );
    };
    const handleOffline = () => {
      clearHideTimeout();
      setIsOnline(false);
      setVisible(true);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      clearHideTimeout();
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  if (!visible) return null;

  const Icon = isOnline ? Wifi : WifiOff;
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed left-1/2 top-[calc(env(safe-area-inset-top)+0.75rem)] z-[120] flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-territory-ink px-4 py-2 text-[0.9375rem] font-medium text-territory-canvas shadow-lg"
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
      {isOnline ? "Internet de volta" : "Sem internet agora"}
    </div>
  );
}
