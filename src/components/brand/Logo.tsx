import React from "react";

interface LogoProps {
  className?: string;
  showText?: boolean;
  size?: "sm" | "md" | "lg";
}

export function Logo({ className = "", showText = true, size = "md" }: LogoProps) {
  const iconSizes = {
    sm: "h-7 w-7",
    md: "h-8 w-8",
    lg: "h-10 w-10",
  };

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      {/* Dynamic orbital logo mark */}
      <svg
        className={`${iconSizes[size]} shrink-0`}
        viewBox="0 0 60 60"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <rect width="40" height="40" x="10" y="10" rx="10" fill="#1e293b" />
        <circle
          cx="30"
          cy="30"
          r="12"
          stroke="#7c3aed"
          strokeWidth="3"
          strokeDasharray="60 20"
          strokeLinecap="round"
          className="origin-center animate-[spin_12s_linear_infinite]"
        />
        <circle
          cx="30"
          cy="30"
          r="12"
          stroke="#3b82f6"
          strokeWidth="2"
          strokeDasharray="30 40"
          strokeLinecap="round"
          opacity="0.7"
        />
        <path
          d="M26 24C26 22.8954 26.8954 22 28 22H32C33.6569 22 35 23.3431 35 25C35 26.6569 33.6569 28 32 28H26V38"
          stroke="#ffffff"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M26 28H33"
          stroke="#60a5fa"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>

      {showText && (
        <span className="font-headline-sm text-headline-sm text-on-surface tracking-tight font-bold">
          PeoplePay<span className="text-primary">360</span>
        </span>
      )}
    </div>
  );
}
