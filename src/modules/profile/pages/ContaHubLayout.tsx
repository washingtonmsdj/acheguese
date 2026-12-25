import type { ChangeEvent } from "react";
import { Helmet } from "react-helmet-async";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Accessibility,
  ChevronRight,
  CircleHelp,
  Heart,
  KeyRound,
  LockKeyhole,
  LogOut,
  MapPin,
  Shield,
  SlidersHorizontal,
  Store,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/core/auth/hooks/useAuth";
import { ACCOUNT_PATHS } from "@/core/routing/config/account";
import { AccountSettingsShell } from "@/modules/profile/components/AccountSettingsShell";
import { ManagedProfilesPanel } from "@/modules/profile/components/ManagedProfilesPanel";
import { ProfileHeaderCompact } from "@/modules/profile/components/hub";
import type {
  MultiProfileRecord,
  Profile as RuntimeProfile,
} from "@/core/profiles/services/multi-profile/types";
import { SUPPORT_PATH } from "@/shared/constants/legal";

export interface ContaHubLayoutProps {
  readonly personalProfile: MultiProfileRecord | RuntimeProfile | null;
  readonly isVerified: boolean;
  readonly canOpenPublicProfile: boolean;
  readonly handle: string;
  readonly territoryLabel?: string;
  readonly userEmail: string;
  readonly profileCount: number;
  readonly businessCount: number;
  readonly businessesPath: string;
  readonly onAvatarChange: (
    event: ChangeEvent<HTMLInputElement>,
    profileId: string | null,
  ) => void;
}

function OverviewRow({
  icon: Icon,
  title,
  detail,
  to,
}: {
  icon: LucideIcon;
  title: string;
  detail?: string;
  to: string;
}) {
  return (
    <li>
      <Link to={to} className="flex min-h-14 items-center gap-3 py-2">
        <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{title}</span>
          {detail ? (
            <span className="block text-sm text-territory-muted">{detail}</span>
          ) : null}
        </span>
        <ChevronRight
          className="h-5 w-5 shrink-0 text-territory-muted"
          aria-hidden="true"
        />
      </Link>
    </li>
  );
}

function countLabel(count: number, one: string, many: string): string {
  return count === 1 ? `1 ${one}` : `${count} ${many}`;
}

export function ContaHubLayout({
  personalProfile,
  isVerified,
  canOpenPublicProfile,
  handle,
  territoryLabel,
  userEmail,
  profileCount,
  businessCount,
  businessesPath,
  onAvatarChange,
}: ContaHubLayoutProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { signOut } = useAuth();
  const profilesView =
    new URLSearchParams(location.search).get("section") === "profiles";

  const handleSignOut = async () => {
    try {
      await signOut();
      navigate("/");
    } catch {
      toast.error("Não foi possível sair da conta agora.");
    }
  };

  return (
    <>
      <Helmet>
        <title>
          {profilesView ? "Meus perfis | Achegue-se" : "Minha conta | Achegue-se"}
        </title>
        <meta
          name="description"
          content="Identidade, território, preferências e segurança da sua conta."
        />
      </Helmet>

      <AccountSettingsShell
        title={profilesView ? "Meus perfis" : "Minha conta"}
        description={
          profilesView ? "Troque, edite e revise os perfis da sua conta." : undefined
        }
        showBack
      >
        {profilesView ? (
          <ManagedProfilesPanel />
        ) : (
          <>
            <ProfileHeaderCompact
              displayedProfile={personalProfile}
              userEmail={userEmail}
              isVerified={isVerified}
              canOpenPublicProfile={canOpenPublicProfile}
              handle={handle}
              onAvatarChange={onAvatarChange}
            />

            <ul className="acc-section">
              <OverviewRow
                icon={UsersRound}
                title="Meus perfis"
                detail={countLabel(profileCount, "perfil", "perfis")}
                to={ACCOUNT_PATHS.profiles}
              />
              <OverviewRow
                icon={Store}
                title="Minhas empresas"
                detail={
                  businessCount > 0
                    ? countLabel(businessCount, "empresa", "empresas")
                    : "Nenhuma empresa vinculada a esta conta."
                }
                to={businessesPath}
              />
              <OverviewRow
                icon={Heart}
                title="Meus favoritos"
                detail="Empresas que você salvou"
                to={ACCOUNT_PATHS.favorites}
              />
              <OverviewRow
                icon={MapPin}
                title="Endereços e território"
                detail={territoryLabel || "Falta dizer onde você mora"}
                to={ACCOUNT_PATHS.addresses}
              />
            </ul>

            <ul className="acc-section">
              <OverviewRow icon={KeyRound} title="Dados de acesso" to={ACCOUNT_PATHS.access} />
              <OverviewRow icon={LockKeyhole} title="Senha e segurança" to={ACCOUNT_PATHS.security} />
              <OverviewRow icon={Shield} title="Privacidade e dados" to={ACCOUNT_PATHS.privacy} />
              <OverviewRow icon={SlidersHorizontal} title="Preferências do aplicativo" to={ACCOUNT_PATHS.preferences} />
              <OverviewRow icon={Accessibility} title="Acessibilidade" to={ACCOUNT_PATHS.accessibility} />
              <OverviewRow icon={CircleHelp} title="Ajuda" to={SUPPORT_PATH} />
            </ul>

            <div className="acc-section">
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="min-h-14 w-full gap-3 !justify-start font-medium text-territory-error"
              >
                <LogOut className="h-5 w-5" aria-hidden="true" />
                Sair da conta
              </button>
            </div>
          </>
        )}
      </AccountSettingsShell>
    </>
  );
}
