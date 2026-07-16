"use client";

import { useEffect } from "react";
import { PageError } from "@/components/Feedback";

export default function ErrorBoundary({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
    useEffect(() => {
        console.error(error);
    }, [error]);

    return <PageError title="Something went wrong" message="Please try again. If the problem continues, return to the dashboard." onRetry={reset} />;
}
