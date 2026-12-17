import type {
  MessagingInboxProvider,
  MessagingProviderId,
} from "../inboxTypes";
import { businessMessagingProvider } from "./BusinessMessagingProvider";

/**
 * Autoridade única de "quais providers de inbox existem". Corte do MVP:
 * só `business` registrado; `classifieds`/`community` são ids válidos de
 * rota/lifecycle, mas sem provider não entram na inbox unificada (módulos
 * pausados). Registrar um provider aqui é o único passo para ele existir;
 * nenhuma outra lista deve duplicar este conjunto.
 */
const MESSAGING_PROVIDER_REGISTRY: Partial<
  Record<MessagingProviderId, MessagingInboxProvider>
> = {
  business: businessMessagingProvider,
};

export function getMessagingProvider(
  providerId: MessagingProviderId,
): MessagingInboxProvider | null {
  return MESSAGING_PROVIDER_REGISTRY[providerId] ?? null;
}

export function getRegisteredMessagingProviderIds(): MessagingProviderId[] {
  return (
    Object.entries(MESSAGING_PROVIDER_REGISTRY) as Array<
      [MessagingProviderId, MessagingInboxProvider | undefined]
    >
  )
    .filter(([, provider]) => Boolean(provider))
    .map(([providerId]) => providerId);
}

export function getRegisteredMessagingProviders(): MessagingInboxProvider[] {
  return getRegisteredMessagingProviderIds()
    .map((providerId) => MESSAGING_PROVIDER_REGISTRY[providerId])
    .filter(
      (provider): provider is MessagingInboxProvider => Boolean(provider),
    );
}

export function isMessagingProviderId(
  value: string | undefined,
): value is MessagingProviderId {
  return (
    value === "business" ||
    value === "classifieds" ||
    value === "community"
  );
}
