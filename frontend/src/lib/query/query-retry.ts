import { isApiError } from "@/lib/api/api-erros";

const MAX_RETRIES = 1;

const RETRYABLE_CLIENT_STATUSES = new Set([
    408, // Request Timeout
    429, // Too Many Requests
]);

export function shouldRetryQuery(error: unknown, failureCount: number): boolean {
    if (!isApiError(error)) {
        return failureCount < MAX_RETRIES;
    }

    if (error.kind === "contract") {
        return false;
    }

    const status = error.status;

    if (status !== undefined && status >= 400 && status < 500 ) {
        if (!RETRYABLE_CLIENT_STATUSES.has(status)) {
            return false;
        }
    }

    return failureCount < MAX_RETRIES;
}