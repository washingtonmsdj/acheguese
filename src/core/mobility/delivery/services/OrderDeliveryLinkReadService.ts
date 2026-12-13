import { supabase } from "@/integrations/supabase";
import { ORDER_DELIVERY_LINK_SOURCE_TYPES } from "./orderDeliveryLinkSource";
import type { Tables } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import { parseFareMoney } from "../../services/fareMoney";

type RideRow = Tables<"ride_requests">;

export type OrderDeliveryLinkRide = Pick<
  RideRow,
  | "id"
  | "status"
  | "ride_mode"
  | "driver_profile_id"
  | "origin"
  | "destination"
  | "origin_lat"
  | "origin_lng"
  | "destination_lat"
  | "destination_lng"
  | "proof_of_delivery"
  | "final_price"
  | "suggested_price"
  | "created_at"
>;

export type OrderDeliveryPricingSnapshot = Pick<
  RideRow,
  "final_price" | "suggested_price"
>;

/**
 * Projection read by the ride -> order sync (the only consumer of
 * getByRideId): the link guard (mode/source), the status fallback,
 * the actor profiles, the delivery proof and the prices of the
 * financial snapshot. Addresses, coordinates and created_at belong
 * to the by-order tracking projection below, not to the sync
 * (mobilidade-entregas-14).
 */
export type OrderDeliverySyncRide = Pick<
  RideRow,
  | "id"
  | "status"
  | "source_type"
  | "source_id"
  | "ride_mode"
  | "passenger_profile_id"
  | "driver_profile_id"
  | "proof_of_delivery"
  | "final_price"
  | "suggested_price"
>;

const ORDER_DELIVERY_LINK_SELECT =
  "id, status, ride_mode, driver_profile_id, origin, destination, origin_lat, origin_lng, destination_lat, destination_lng, proof_of_delivery, final_price, suggested_price, created_at" as const;

const ORDER_DELIVERY_SYNC_SELECT =
  "id, status, source_type, source_id, ride_mode, passenger_profile_id, driver_profile_id, proof_of_delivery, final_price, suggested_price" as const;

/** Fare cru do banco não sai da fronteira: inválido vira null. */
function normalizeRideFare<
  T extends { final_price: unknown; suggested_price: unknown },
>(row: T | null): T | null {
  if (!row) return null;
  return {
    ...row,
    final_price: parseFareMoney(row.final_price),
    suggested_price: parseFareMoney(row.suggested_price),
  };
}

/**
 * Read boundary for the order <-> delivery link.
 *
 * The link contract has two halves, both enforced here: the source
 * (source_type in ORDER_DELIVERY_LINK_SOURCE_TYPES + source_id = the
 * order id) AND the mode (ride_mode = "motoboy"). A passenger ride
 * that carries a link source is not the order's delivery — the write
 * side (syncRideStatusToOrder) and the requester-side filter
 * (isDeliveryRideOfSource) already refuse it; the by-order lookups
 * below do the same since onda entregas-10.
 *
 * It intentionally excludes recipient contact data, operational failure
 * metadata and unrelated ride fields. Driver GPS remains in the tracking
 * authority and is never read here.
 *
 * The by-order projection returns only fields with a production reader
 * (mobilidade-entregas-15): the link keys (source_type/source_id) are
 * query filters, not returned columns, and passenger_profile_id is read
 * only by the sync, on its own projection. The four route coordinates
 * DO have readers — the gastronomy tracking surfaces feed them to
 * RideTrackingMap — so they stay; removing them would leave the map
 * permanently without coordinates.
 *
 * getByRideId is the deliberate exception to the mode filter: the sync
 * reads the row to REFUSE out-of-contract rides itself, so the lookup
 * stays unfiltered — but on its own narrow sync projection
 * (OrderDeliverySyncRide), without the tracking fields.
 *
 * Consumers audited in mobilidade-entregas-16: the tracking snapshot
 * leaves this boundary only through OrderDeliveryLinkService
 * (getTrackingSnapshotByOrderId -> gastronomy useOrderTracking and
 * mobility useBusinessOrderDeliveryTracking, the latter behind the
 * Central business orders screen) plus the pricing-only lookup in the
 * gastronomy OrderService. The admin motoboy reads are a SEPARATE
 * boundary (AdminMotoboyReadService, operational list/aggregates with
 * its own projection) — they never read this snapshot. The consumer
 * set is locked by deliveryTrackingConsumers.spec.ts.
 */
export class OrderDeliveryLinkReadService {
  static async getLatestByOrderId(
    orderId: string,
  ): Promise<OrderDeliveryLinkRide | null> {
    try {
      const { data, error } = await supabase
        .from("ride_requests")
        .select(ORDER_DELIVERY_LINK_SELECT)
        .in("source_type", [...ORDER_DELIVERY_LINK_SOURCE_TYPES])
        .eq("ride_mode", "motoboy")
        .eq("source_id", orderId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) throw error;
      return normalizeRideFare(data);
    } catch (error) {
      logger.error("OrderDeliveryLinkReadService.getLatestByOrderId", error as Error, {
        orderId,
      });
      throw error;
    }
  }

  static async getLatestPricingByOrderId(
    orderId: string,
  ): Promise<OrderDeliveryPricingSnapshot | null> {
    try {
      const { data, error } = await supabase
        .from("ride_requests")
        .select("final_price, suggested_price")
        .in("source_type", [...ORDER_DELIVERY_LINK_SOURCE_TYPES])
        .eq("ride_mode", "motoboy")
        .eq("source_id", orderId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) throw error;
      return normalizeRideFare(data);
    } catch (error) {
      logger.error(
        "OrderDeliveryLinkReadService.getLatestPricingByOrderId",
        error as Error,
        { orderId },
      );
      throw error;
    }
  }

  static async getByRideId(
    rideId: string,
  ): Promise<OrderDeliverySyncRide | null> {
    try {
      const { data, error } = await supabase
        .from("ride_requests")
        .select(ORDER_DELIVERY_SYNC_SELECT)
        .eq("id", rideId)
        .maybeSingle();

      if (error) throw error;
      return normalizeRideFare(data);
    } catch (error) {
      logger.error("OrderDeliveryLinkReadService.getByRideId", error as Error, {
        rideId,
      });
      throw error;
    }
  }

  static async getOrderIdByRideId(rideId: string): Promise<string | null> {
    try {
      const { data, error } = await supabase
        .from("ride_requests")
        .select("source_id")
        .eq("id", rideId)
        .in("source_type", [...ORDER_DELIVERY_LINK_SOURCE_TYPES])
        .maybeSingle();

      if (error) throw error;
      return data?.source_id ?? null;
    } catch (error) {
      logger.error("OrderDeliveryLinkReadService.getOrderIdByRideId", error as Error, {
        rideId,
      });
      throw error;
    }
  }
}
