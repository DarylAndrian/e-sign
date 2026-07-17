"use client";

import { AlertTriangle, CheckCircle2, RefreshCw, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button, Card } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";

export function Spinner({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg className={cn("animate-spin", className)} viewBox="0 0 24 24" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
  );
}

export function Skeleton({ className = "h-4 w-full" }: { className?: string }) {
  return <div aria-hidden="true" className={cn("animate-pulse rounded-lg bg-surface-muted", className)} />;
}

export function EmptyState({ icon: Icon, title, description, action }: { icon: LucideIcon; title: string; description: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <div className="rounded-2xl bg-surface-subtle p-4 text-primary-text"><Icon className="h-7 w-7" aria-hidden="true" /></div>
      <h2 className="mt-4 text-base font-bold text-foreground">{title}</h2>
      <p className="mt-1 max-w-sm text-sm leading-6 text-muted">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Toast({ message }: { message: string }) {
  return (
    <div role="status" aria-live="polite" className="fixed bottom-5 left-1/2 z-[70] flex min-h-11 -translate-x-1/2 items-center gap-2 rounded-[10px] border border-border bg-surface px-4 text-sm font-semibold text-foreground shadow-xl">
      <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
      {message}
    </div>
  );
}

export function InlineAlert({ message, onRetry, className = "" }: { message: string; onRetry?: () => void; className?: string }) {
  return (
    <div role="alert" className={cn("flex flex-col gap-3 rounded-[10px] border border-red-200 bg-danger-soft px-4 py-3 text-sm text-danger sm:flex-row sm:items-center sm:justify-between dark:border-red-900/70", className)}>
      <span className="flex items-start gap-2 leading-6">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        {message}
      </span>
      {onRetry && <Button type="button" variant="outline" size="sm" onClick={onRetry} className="shrink-0"><RefreshCw className="h-4 w-4" aria-hidden="true" /> Try again</Button>}
    </div>
  );
}

export function PageLoading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex min-h-64 flex-col items-center justify-center gap-3" role="status" aria-live="polite">
      <Spinner className="h-8 w-8 text-primary-text" />
      <span className="text-sm font-medium text-muted">{label}</span>
    </div>
  );
}

export function PageError({
  title = "We couldn't load this page",
  message = "Please try again.",
  onRetry,
  action,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
  action?: ReactNode;
}) {
  return (
    <div className="flex min-h-96 items-center justify-center px-4">
      <Card className="w-full max-w-md p-7 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-danger-soft text-danger"><AlertTriangle className="h-6 w-6" aria-hidden="true" /></span>
        <h1 className="mt-4 text-lg font-bold text-foreground">{title}</h1>
        <p className="mt-2 text-sm leading-6 text-muted">{message}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {onRetry && <Button type="button" onClick={onRetry}><RefreshCw className="h-4 w-4" aria-hidden="true" /> Try again</Button>}
          {action}
        </div>
      </Card>
    </div>
  );
}
