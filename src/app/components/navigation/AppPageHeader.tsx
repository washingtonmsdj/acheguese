import type { FormEvent } from "react";
import { Bell, MessageCircle } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";

import { isPlatformCapabilityEnabled } from "@/app/config/lifecycleRegistry";
import { ACCOUNT_PATHS } from "@/core/routing/config/account";
import { LAUNCH_URLS } from "@/core/routing/config/territory";
import { useAppUrls } from "@/core/routing/hooks/useAppUrls";
import { useSessionContext } from "@/core/session";
import { PublicBrandHeader } from "./PublicBrandHeader";

const URLS = {
  nearby: LAUNCH_URLS.nearby,
  business: LAUNCH_URLS.business,
  map: LAUNCH_URLS.map,
  search: LAUNCH_URLS.search,
};

/**
 * Topo das telas com moldura (avisos, mensagens, perfil público, estado e
 * cidade). É o mesmo topo do território, com os atalhos de quem está na conta.
 */
export function AppPageHeader() {
  const navigate = useNavigate();
  const { user } = useSessionContext();
  const appUrls = useAppUrls();
  const showNotifications = isPlatformCapabilityEnabled("notifications");
  const showMessages = isPlatformCapabilityEnabled("messaging");

  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const query = String(new FormData(event.currentTarget).get("q") ?? "").trim();
    navigate(
      query ? `${URLS.search}?q=${encodeURIComponent(query)}` : URLS.search,
    );
  };

  return (
    <PublicBrandHeader
      urls={URLS}
      accountHref={user ? ACCOUNT_PATHS.home : undefined}
      onSearchSubmit={submitSearch}
      tools={
        user ? (
          <>
            {showNotifications ? (
              <Link to={appUrls.notifications} aria-label="Notificações">
                <Bell aria-hidden="true" />
              </Link>
            ) : null}
            {showMessages ? (
              <Link to={appUrls.messages} aria-label="Mensagens">
                <MessageCircle aria-hidden="true" />
              </Link>
            ) : null}
          </>
        ) : null
      }
    />
  );
}
