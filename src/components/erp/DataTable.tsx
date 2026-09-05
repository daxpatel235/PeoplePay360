"use client";

import React from "react";
import { cn } from "@/lib/utils";
import { Inbox } from "lucide-react";

export interface Column<T> {
  key: string;
  header: string;
  /** Right-align numeric/monetary values per ERP convention. */
  numeric?: boolean;
  width?: string;
  className?: string;
  hideBelow?: "sm" | "md" | "lg" | "xl";
  render: (row: T) => React.ReactNode;
}

const HIDE_CLASS = {
  sm: "hidden sm:table-cell",
  md: "hidden md:table-cell",
  lg: "hidden lg:table-cell",
  xl: "hidden xl:table-cell",
} as const;

export function DataTable<T>({
  columns,
  rows,
  getRowId,
  onRowClick,
  selectedId,
  emptyMessage = "No records found",
  stickyHeader = true,
  maxHeight,
}: {
  columns: Column<T>[];
  rows: T[];
  getRowId: (row: T) => string;
  onRowClick?: (row: T) => void;
  selectedId?: string | null;
  emptyMessage?: string;
  stickyHeader?: boolean;
  maxHeight?: string;
}) {
  return (
    <div
      className="rounded-md border border-pp-border-light bg-card overflow-auto"
      style={maxHeight ? { maxHeight } : undefined}
    >
      <table className="w-full border-collapse text-left">
        <thead className={cn(stickyHeader && "sticky top-0 z-10")}>
          <tr className="bg-[#FAFAFA] border-b border-pp-border">
            {columns.map((col) => (
              <th
                key={col.key}
                style={col.width ? { width: col.width } : undefined}
                className={cn(
                  "t-table-head text-pp-text-secondary px-3 py-2 whitespace-nowrap",
                  col.numeric && "text-right",
                  col.hideBelow && HIDE_CLASS[col.hideBelow],
                  col.className
                )}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="px-3 py-10">
                <div className="flex flex-col items-center gap-2 text-pp-text-muted">
                  <Inbox className="h-6 w-6" />
                  <span className="t-secondary">{emptyMessage}</span>
                </div>
              </td>
            </tr>
          ) : (
            rows.map((row) => {
              const id = getRowId(row);
              const isSelected = selectedId === id;
              return (
                <tr
                  key={id}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={cn(
                    "border-b border-pp-border-light last:border-0 transition-colors",
                    onRowClick && "cursor-pointer",
                    isSelected ? "bg-pp-primary-light" : "hover:bg-[#FAFAFA]"
                  )}
                  style={{ height: "var(--pp-row-h)" }}
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={cn(
                        "t-table text-pp-text px-3 py-1.5",
                        col.numeric && "text-right num",
                        col.hideBelow && HIDE_CLASS[col.hideBelow],
                        col.className
                      )}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
