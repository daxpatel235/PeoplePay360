import { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Compact KPI tile: ~100-120px tall, 26px number, minimal decoration. */
export function KpiCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "default",
  className,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon?: LucideIcon;
  tone?: "default" | "success" | "warning" | "error" | "info";
  className?: string;
}) {
  const valueTone = {
    default: "text-pp-text",
    success: "text-pp-success",
    warning: "text-pp-warning",
    error: "text-pp-error",
    info: "text-pp-info",
  }[tone];

  return (
    <div
      className={cn(
        "rounded-md border border-pp-border-light bg-card p-4 flex flex-col justify-between min-h-[104px]",
        className
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="t-secondary text-pp-text-secondary">{label}</span>
        {Icon && <Icon className="h-[18px] w-[18px] text-pp-text-muted shrink-0" />}
      </div>
      <div className="space-y-0.5">
        <div className={cn("t-kpi num", valueTone)}>{value}</div>
        {hint && <div className="t-meta text-pp-text-muted">{hint}</div>}
      </div>
    </div>
  );
}
