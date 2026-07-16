"use client";

import { useEffect } from "react";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
    useEffect(() => {
        console.error(error);
    }, [error]);

    return (
        <html lang="en">
            <body className="min-h-screen bg-slate-50 font-sans text-slate-900">
                <main className="mx-auto flex min-h-screen max-w-lg items-center justify-center px-6 text-center">
                    <div>
                        <h1 className="text-xl font-semibold">Something went wrong</h1>
                        <p className="mt-2 text-sm text-slate-600">Please try again. Your saved documents have not been changed.</p>
                        <button type="button" onClick={reset} className="mt-5 rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white">Try again</button>
                    </div>
                </main>
            </body>
        </html>
    );
}
