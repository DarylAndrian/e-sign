"use client";

import type { ReactNode } from "react";

export function Spinner({ className = "h-5 w-5" }: { className?: string }) {
    return (
        <svg className={`animate-spin ${className}`} viewBox="0 0 24 24" aria-hidden="true">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
    );
}

export function InlineAlert({
    message,
    onRetry,
    className = "",
}: {
    message: string;
    onRetry?: () => void;
    className?: string;
}) {
    return (
        <div role="alert" className={`flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-200 ${className}`}>
            <span>{message}</span>
            {onRetry && (
                <button type="button" onClick={onRetry} className="shrink-0 font-semibold underline underline-offset-2 hover:no-underline">
                    Try again
                </button>
            )}
        </div>
    );
}

export function PageLoading({ label = "Loading…" }: { label?: string }) {
    return (
        <div className="min-h-[16rem] flex flex-col items-center justify-center gap-3" role="status" aria-live="polite">
            <Spinner className="h-8 w-8 text-indigo-600 dark:text-indigo-400" />
            <span className="text-sm text-gray-500 dark:text-gray-400">{label}</span>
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
        <div className="min-h-[16rem] flex items-center justify-center px-4">
            <div className="max-w-md rounded-xl border border-gray-200 bg-white p-8 text-center shadow-sm dark:border-gray-700 dark:bg-gray-800">
                <div className="mb-3 text-3xl" aria-hidden="true">⚠️</div>
                <h1 className="text-lg font-semibold text-gray-900 dark:text-gray-100">{title}</h1>
                <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">{message}</p>
                <div className="mt-5 flex justify-center gap-3">
                    {onRetry && (
                        <button type="button" onClick={onRetry} className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700">
                            Try again
                        </button>
                    )}
                    {action}
                </div>
            </div>
        </div>
    );
}
