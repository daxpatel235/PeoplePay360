import React from "react";
import { cn } from "@/lib/utils";

const SIZE = {
  sm: { box: "h-7 w-7", text: "text-[15px]" },
  md: { box: "h-8 w-8", text: "text-[16px]" },
  lg: { box: "h-10 w-10", text: "text-[20px]" },
} as const;

export function Logo({
  className = "",
  showText = true,
  size = "md",
}: {
  className?: string;
  showText?: boolean;
  size?: keyof typeof SIZE;
}) {
  const s = SIZE[size];
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div
        className={cn(
          "flex shrink-0 items-center justify-center rounded-md bg-pp-primary font-semibold text-white",
          s.box
        )}
        aria-hidden
      >
        <span className={size === "lg" ? "text-[15px]" : "text-[12px]"}>PP</span>
      </div>
      {showText && (
        <span className={cn("font-semibold tracking-tight text-pp-text", s.text)}>
          PeoplePay<span className="text-pp-primary">360</span>
        </span>
      )}
    </div>
  );
}
