import { cn } from "@/lib/utils";

export type StatusTone =
  | "success"
  | "warning"
  | "error"
  | "info"
  | "primary"
  | "neutral";

const TONE_CLASS: Record<StatusTone, string> = {
  success: "bg-pp-success-bg text-pp-success",
  warning: "bg-pp-warning-bg text-pp-warning",
  error: "bg-pp-error-bg text-pp-error",
  info: "bg-pp-info-bg text-pp-info",
  primary: "bg-pp-primary-light text-pp-primary",
  neutral: "bg-[#F1F1F1] text-pp-text-secondary",
};

/** Maps common ERP status words to a tone so badges stay consistent app-wide. */
const STATUS_TONE: Record<string, StatusTone> = {
  active: "success",
  paid: "success",
  approved: "success",
  completed: "success",
  present: "success",
  disbursed: "success",
  "on-time": "success",

  draft: "neutral",
  inactive: "neutral",
  archived: "neutral",
  pending: "warning",
  "expiring soon": "warning",
  "on leave": "warning",
  late: "warning",
  queued: "warning",
  hold: "warning",

  expired: "error",
  rejected: "error",
  absent: "error",
  failed: "error",
  cancelled: "error",

  validated: "info",
  calculated: "info",
  processing: "info",
  leave: "info",
};

export function toneForStatus(status: string): StatusTone {
  return STATUS_TONE[status.toLowerCase()] ?? "neutral";
}

export function StatusBadge({
  status,
  tone,
  className,
}: {
  status: string;
  tone?: StatusTone;
  className?: string;
}) {
  const resolved = tone ?? toneForStatus(status);
  return (
    <span
      className={cn(
        "inline-flex items-center rounded px-1.5 py-0.5 text-[12px] font-medium leading-4 whitespace-nowrap",
        TONE_CLASS[resolved],
        className
      )}
    >
      {status}
    </span>
  );
}
