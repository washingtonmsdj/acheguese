import { Settings } from "lucide-react";
import { Link } from "react-router-dom";

import { NotificationCenter } from "@/app/components/notifications/NotificationCenter";
import { ACCOUNT_PATHS } from "@/core/routing/config/account";

/** Caixa de avisos da conta. */
export default function NotificationsPage() {
  return (
    <main className="mx-auto w-[min(100%_-_2rem,44rem)] pb-10 pt-3 text-territory-ink">
      <div className="flex items-center justify-between gap-3">
        <h1 className="mb-0 mt-0 text-[1.75rem] font-semibold leading-tight tracking-[-0.02em]">
          Notificações
        </h1>
        <Link
          to={ACCOUNT_PATHS.notifications}
          aria-label="Preferências de notificação"
          className="-mr-2 grid h-11 w-11 place-items-center rounded-full hover:bg-territory-raised"
        >
          <Settings className="h-5 w-5" aria-hidden="true" />
        </Link>
      </div>
      <NotificationCenter />
    </main>
  );
}
