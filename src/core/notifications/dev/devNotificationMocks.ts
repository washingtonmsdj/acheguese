import {
  DEV_BYPASS_USER_ID,
  type DevBypassArea,
} from "@/core/session/dev/devAuthBypass";
import type { Notification, NotificationFilters } from "../types";
import { normalizeNotificationListLimit } from "../utils/notificationListLimit";

/**
 * DEV-ONLY example notifications for the mobility showcase (onda-pc-1,
 * frente dev-cadastro).
 *
 * Served by `NotificationService` INSTEAD of the real `notifications`
 * table only while the dev auth bypass gate is active AND the current
 * session user is the stub user. Outside the gate, nothing in this
 * module is ever read.
 *
 * The settings pages of both mobility areas render the account's
 * notification list (`DriverNotifications`); the stub account has no
 * rows in the real table, so the card showed its error/empty state.
 * Each area gets a list that tells the same story as its rides /
 * deliveries fixtures (same events, same values — cross-checked against
 * devDriverMocks / devMotoboyMocks):
 *  - motorista: today's completed ride Barra -> Ondina (R$ 31,75, pix),
 *    the card payment of Pituba -> Itaigara (R$ 24,00), Mariana S.'s
 *    5-star rating of today's first ride, and the documents-approved
 *    system notice that matches the Cadastro showcase.
 *  - motoboy: the pix payment of today's Pizzaria Sabor da Barra
 *    delivery (R$ 12,00), the completed Acai do Porto delivery
 *    (R$ 11,00), Doceria Doce Mel's 5-star rating of yesterday's
 *    delivery, and the verification-approved system notice.
 * Both lists: 4 items, 2 unread — the stats the service reports under
 * the gate are derived from these same lists, so they never disagree.
 *
 * Note on types: the canonical notification type set has no
 * delivery-specific type (the product's own `DriverNotifications` icon
 * map has no delivery entry either), so the completed-delivery notice
 * reuses `ride_completed` with delivery wording — the type string is
 * never displayed; title and message carry the showcase.
 */

function minutesAgo(now: Date, minutes: number): string {
  return new Date(now.getTime() - minutes * 60_000).toISOString();
}

function devNotification(
  now: Date,
  spec: {
    id: string;
    type: string;
    category: Notification["category"];
    title: string;
    message: string;
    read: boolean;
    priority: Notification["priority"];
    minutesAgo: number;
    metadata: Notification["metadata"];
  },
): Notification {
  const createdAt = minutesAgo(now, spec.minutesAgo);
  return {
    id: spec.id,
    user_id: DEV_BYPASS_USER_ID,
    type: spec.type,
    category: spec.category,
    title: spec.title,
    message: spec.message,
    read: spec.read,
    priority: spec.priority,
    metadata: spec.metadata,
    created_at: createdAt,
    updated_at: createdAt,
    deleted_at: null,
    read_at: spec.read ? createdAt : undefined,
  };
}

export function buildDevNotifications(
  area: DevBypassArea,
  now: Date = new Date(),
): Notification[] {
  if (area === "motoboy") {
    return [
      devNotification(now, {
        id: "dev-notif-mby-1",
        type: "payment_received",
        category: "transactional",
        title: "Pagamento recebido",
        message:
          "Pix de R$ 12,00 pela entrega Pizzaria Sabor da Barra (Barra) -> Ondina.",
        read: false,
        priority: "medium",
        minutesAgo: 50,
        metadata: { price: 12.0 },
      }),
      devNotification(now, {
        id: "dev-notif-mby-2",
        type: "ride_completed",
        category: "transactional",
        title: "Entrega concluída",
        message:
          "Açaí do Porto (Rio Vermelho) -> Nordeste de Amaralina · R$ 11,00.",
        read: false,
        priority: "medium",
        minutesAgo: 125,
        metadata: { price: 11.0 },
      }),
      devNotification(now, {
        id: "dev-notif-mby-3",
        type: "new_rating",
        category: "social",
        title: "Nova avaliação: 5 estrelas",
        message: "Doceria Doce Mel avaliou a entrega de ontem com 5 estrelas.",
        read: true,
        priority: "low",
        minutesAgo: 60 * 26,
        metadata: { rating: 5 },
      }),
      devNotification(now, {
        id: "dev-notif-mby-4",
        type: "system_alert",
        category: "system",
        title: "Verificação concluída",
        message: "Seus documentos foram aprovados. Cadastro de entregas ativo.",
        read: true,
        priority: "low",
        minutesAgo: 60 * 24 * 3,
        metadata: {},
      }),
    ];
  }

  // "passageiro" has no driver-settings surface; the driver list is the
  // fallback, exactly like the identity seam's default area.
  return [
    devNotification(now, {
      id: "dev-notif-mot-1",
      type: "ride_completed",
      category: "transactional",
      title: "Corrida concluída",
      message: "Barra -> Ondina · R$ 31,75 (pix).",
      read: false,
      priority: "medium",
      minutesAgo: 35,
      metadata: {
        ride_id: "dev-ride-hoje-3",
        origin: "Barra",
        destination: "Ondina",
        price: 31.75,
      },
    }),
    devNotification(now, {
      id: "dev-notif-mot-2",
      type: "payment_received",
      category: "transactional",
      title: "Pagamento recebido",
      message: "R$ 24,00 no cartão pela corrida Pituba -> Itaigara.",
      read: false,
      priority: "medium",
      minutesAgo: 60 * 3,
      metadata: { ride_id: "dev-ride-hoje-2", price: 24.0 },
    }),
    devNotification(now, {
      id: "dev-notif-mot-3",
      type: "new_rating",
      category: "social",
      title: "Nova avaliação: 5 estrelas",
      message:
        "Mariana S. avaliou a corrida de hoje (Nordeste de Amaralina -> Rio Vermelho) com 5 estrelas.",
      read: true,
      priority: "low",
      minutesAgo: 60 * 5 + 30,
      metadata: { ride_id: "dev-ride-hoje-1", rating: 5 },
    }),
    devNotification(now, {
      id: "dev-notif-mot-4",
      type: "system_alert",
      category: "system",
      title: "Documentos verificados",
      message:
        "Sua CNH e o documento do veículo foram aprovados. Cadastro ativo.",
      read: true,
      priority: "low",
      minutesAgo: 60 * 24 * 2,
      metadata: {},
    }),
  ];
}

/**
 * Applies the same filter semantics as the real query in
 * `NotificationService.getUserNotifications` (read / category / type /
 * priority / cursor / limit, newest first) to an example list, so the
 * showcase behaves like the product for any consumer of the service.
 */
export function selectDevNotifications(
  list: Notification[],
  filters: NotificationFilters = {},
): Notification[] {
  const limit = normalizeNotificationListLimit(filters.limit);

  return list
    .filter((notification) => notification.deleted_at === null)
    .filter(
      (notification) =>
        filters.read === undefined || notification.read === filters.read,
    )
    .filter(
      (notification) =>
        !filters.category || notification.category === filters.category,
    )
    .filter((notification) => {
      if (!filters.type) return true;
      const types = Array.isArray(filters.type)
        ? filters.type
        : [filters.type];
      return types.includes(notification.type);
    })
    .filter((notification) => {
      if (!filters.priority) return true;
      const priorities = Array.isArray(filters.priority)
        ? filters.priority
        : [filters.priority];
      return priorities.includes(notification.priority);
    })
    .filter((notification) => {
      if (!filters.cursor) return true;
      const cursorCreatedAt = new Date(filters.cursor.createdAt).toISOString();
      return (
        notification.created_at < cursorCreatedAt ||
        (notification.created_at === cursorCreatedAt &&
          notification.id < filters.cursor.id)
      );
    })
    .slice(0, limit);
}
