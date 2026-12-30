import type { LucideIcon } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { cn } from "@/shared/utils/cn";
import {
  adminStatsTrendDisplay,
  adminStatsValueDisplay,
} from "./AdminStatsCard.model";

interface AdminStatsCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon?: LucideIcon;
  iconColor?: string;
  trend?: {
    value: number;
    isPositive: boolean;
  };
  loading?: boolean;
}

export function AdminStatsCard({
  title,
  value,
  subtitle,
  icon: Icon,
  iconColor = "text-primary",
  trend,
  loading = false,
}: AdminStatsCardProps) {
  if (loading) {
    return (
      <Card className="border-border/70 shadow-sm">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            {title}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="h-8 w-24 animate-pulse rounded bg-muted" />
          {subtitle ? <div className="mt-1 h-4 w-32 animate-pulse rounded bg-muted" /> : null}
        </CardContent>
      </Card>
    );
  }

  const trendDisplay = adminStatsTrendDisplay(trend);

  return (
    <Card className="border-border/70 shadow-sm">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            {title}
          </CardTitle>
          {Icon ? <Icon className={cn("h-4 w-4", iconColor)} /> : null}
        </div>
      </CardHeader>
      <CardContent>
        <div className="flex items-baseline gap-2">
          <div className="text-2xl font-bold">{adminStatsValueDisplay(value)}</div>
          {trendDisplay ? (
            <span
              className={cn(
                "text-xs font-medium",
                trendDisplay.tone === "positive" && "text-green-600",
                trendDisplay.tone === "negative" && "text-red-600",
                trendDisplay.tone === "neutral" && "text-muted-foreground",
              )}
            >
              {trendDisplay.label}
            </span>
          ) : null}
        </div>
        {subtitle ? <p className="mt-1 text-xs text-muted-foreground">{subtitle}</p> : null}
      </CardContent>
    </Card>
  );
}
