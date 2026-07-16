export class RequestError extends Error {
    constructor(
        message: string,
        public readonly status?: number
    ) {
        super(message);
        this.name = "RequestError";
    }
}

/**
 * Fetch JSON from an application route and turn both API and network failures
 * into one predictable error type for client components.
 */
export async function requestJson<T>(input: RequestInfo | URL, init?: RequestInit): Promise<T> {
    let response: Response;
    try {
        response = await fetch(input, init);
    } catch {
        throw new RequestError("We couldn't connect right now. Check your connection and try again.");
    }

    const body = await response.json().catch(() => null) as { error?: unknown } | T | null;

    if (!response.ok) {
        const error = body && typeof body === "object" && "error" in body && typeof body.error === "string"
            ? body.error
            : "We couldn't complete that request. Please try again.";
        throw new RequestError(error, response.status);
    }

    return body as T;
}

export function friendlyError(error: unknown, fallback = "Something went wrong. Please try again.") {
    return error instanceof Error && error.message ? error.message : fallback;
}
