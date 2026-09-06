"use client";

/**
 * The row-level action menu used by every CRUD screen.
 *
 * This product has no Delete. Records are archived, cancelled, terminated or
 * deactivated - all reversible, all audited, none destructive (see
 * backend/app/services/archive_service.py). That policy only holds if the UI
 * offers the alternatives everywhere, so this component exists to make the
 * full set of lifecycle options the path of least resistance on every screen
 * rather than something each view reinvents.
 *
 * Actions are declared, not hardcoded: each screen passes the transitions
 * that make sense for its domain, already filtered by what the signed-in
 * user may actually do. An action the user lacks permission for is never
 * rendered - the server would 403 it anyway, and offering a button that
 * fails is worse than not offering it.
 */

import React from "react";
import { MoreHorizontal, Loader2 } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export interface RowAction {
  key: string;
  label: string;
  icon?: LucideIcon;
  /** Hides the item entirely - use for permission and state gating. */
  hidden?: boolean;
  /** Shown but not clickable, with `disabledReason` as the tooltip. */
  disabled?: boolean;
  disabledReason?: string;
  /**
   * Renders in the warning colour and sits below a separator. Use for
   * withdrawing actions (Archive, Cancel, Terminate, Deactivate) - they are
   * reversible, so this is a "slow down", not a "danger".
   */
  withdrawing?: boolean;
  onSelect: () => void | Promise<void>;
}

export function RowActions({
  actions,
  busy = false,
  align = "end",
}: {
  actions: RowAction[];
  busy?: boolean;
  align?: "start" | "end";
}) {
  const visible = actions.filter((a) => !a.hidden);
  const primary = visible.filter((a) => !a.withdrawing);
  const withdrawing = visible.filter((a) => a.withdrawing);

  if (visible.length === 0) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Actions"
        onClick={(e) => e.stopPropagation()}
        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-pp-text-secondary transition-colors hover:bg-[#F1F5F9] hover:text-pp-text"
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <MoreHorizontal className="h-4 w-4" />
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="w-56">
        {primary.map((action) => (
          <ActionItem key={action.key} action={action} />
        ))}
        {withdrawing.length > 0 && primary.length > 0 && <DropdownMenuSeparator />}
        {withdrawing.map((action) => (
          <ActionItem key={action.key} action={action} />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ActionItem({ action }: { action: RowAction }) {
  const Icon = action.icon;
  return (
    <DropdownMenuItem
      disabled={action.disabled}
      title={action.disabled ? action.disabledReason : undefined}
      onClick={(e) => {
        e.stopPropagation();
        if (!action.disabled) action.onSelect();
      }}
      className={cn(
        "t-body",
        action.withdrawing && !action.disabled && "text-pp-warning"
      )}
    >
      {Icon && <Icon className="mr-2 h-3.5 w-3.5" />}
      {action.label}
    </DropdownMenuItem>
  );
}

/**
 * The Active / Archived switch that sits above a list.
 *
 * Every archivable screen gets one: archiving is only honest as an
 * alternative to deletion if the archived records remain visible and
 * restorable, so the tab is part of the same feature, not an extra.
 */
export function ArchiveTabs({
  value,
  onChange,
  activeLabel = "Active",
  archivedCount,
}: {
  value: "active" | "archived";
  onChange: (next: "active" | "archived") => void;
  activeLabel?: string;
  archivedCount?: number;
}) {
  const tabs: { key: "active" | "archived"; label: string }[] = [
    { key: "active", label: activeLabel },
    {
      key: "archived",
      label:
        archivedCount != null ? `Archived (${archivedCount})` : "Archived",
    },
  ];

  return (
    <div className="inline-flex rounded-md border border-pp-border-light bg-card p-0.5">
      {tabs.map((tab) => (
        <button
          key={tab.key}
          type="button"
          onClick={() => onChange(tab.key)}
          className={cn(
            "rounded px-3 py-1 t-body transition-colors",
            value === tab.key
              ? "bg-pp-primary-light font-medium text-pp-primary"
              : "text-pp-text-secondary hover:text-pp-text"
          )}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

/**
 * The banner shown at the top of an archived record's row set, so nobody
 * mistakes the Archived tab for the live workspace.
 */
export function ArchivedNotice({ entity }: { entity: string }) {
  return (
    <div className="mb-3 rounded-md border border-pp-border-light bg-[#FFF8E7] px-3 py-2 t-secondary text-pp-text-secondary">
      These {entity} have been archived. They are excluded from the active
      workspace and from any new work, but nothing has been deleted — restore
      one at any time and it returns exactly as it was.
    </div>
  );
}
