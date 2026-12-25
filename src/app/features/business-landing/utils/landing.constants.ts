import {
  Clock3,
  ShieldCheck,
  Star,
  Truck,
  MessageCircle,
} from "lucide-react";
import { getAllCategories } from "@/core/business/config/categoryFilters";
import type { Category, QuickFilter } from "../sections/types";

export const CATEGORIES: readonly Category[] = getAllCategories().map((category) => ({
  icon: category.icon,
  label: category.labelPlural,
  iconColor: "text-territory-brand",
  bg: "border-territory-border bg-territory-brand/10",
  slug: category.slug,
}));

export const QUICK_FILTERS: readonly QuickFilter[] = [
  { id: "open_now", label: "Aberto agora", icon: Clock3 },
  { id: "verified", label: "Verificadas", icon: ShieldCheck },
  { id: "recommended", label: "Recomendadas", icon: Star },
  { id: "whatsapp", label: "WhatsApp", icon: MessageCircle },
  { id: "delivery", label: "Entrega no bairro", icon: Truck },
] as const;
