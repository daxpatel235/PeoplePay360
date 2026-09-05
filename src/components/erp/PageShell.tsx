"use client";

import React from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

/** Standard ERP page container: 24px padding, no centering. */
export function PageShell({ children }: { children: React.ReactNode }) {
  return <div className="p-6 space-y-5">{children}</div>;
}

export interface Crumb {
  label: string;
  href?: string;
}

export function Breadcrumb({ items }: { items: Crumb[] }) {
  return (
    <nav className="flex items-center gap-1 t-meta text-pp-text-muted">
      {items.map((item, i) => (
        <React.Fragment key={`${item.label}-${i}`}>
          {i > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0" />}
          {item.href ? (
            <Link href={item.href} className="hover:text-pp-text transition-colors">
              {item.label}
            </Link>
          ) : (
            <span className="text-pp-text-secondary">{item.label}</span>
          )}
        </React.Fragment>
      ))}
    </nav>
  );
}

/** Page title row with optional description and right-aligned actions. */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="space-y-1">
        <h1 className="t-page-title text-pp-text">{title}</h1>
        {description && (
          <p className="t-secondary text-pp-text-secondary max-w-3xl">{description}</p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Search / filter / view-control strip that sits above main content. */
export function Toolbar({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-pp-border-light bg-card p-2">
      {children}
    </div>
  );
}

/** Titled divider for long detail pages. */
export function Section({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between border-b border-pp-border-light pb-2">
        <h2 className="t-subsection text-pp-text">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}
