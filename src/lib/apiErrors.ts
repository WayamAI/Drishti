import { ApiError } from "@/lib/apiClient";
import { notify } from "@/lib/notify";

/**
 * Narrow a caught value to an ApiError.
 *
 * Mutation callbacks catch `unknown`, and describeApiError wants the typed
 * error or null. Doing the check once here stops every call site inventing
 * its own — and stops a non-ApiError throw rendering as "[object Object]".
 */
export function toApiError(error: unknown): ApiError | null {
  return error instanceof ApiError ? error : null;
}

/** Plain-language cause. A viewer cannot act on "TypeError: failed to fetch". */
export function describeApiError(error: ApiError | null): { title: string; message: string } {
  if (!error) return { title: "Could not load this data", message: "An unknown error occurred." };
  if (error.isNetworkError) {
    return {
      title: "Can't reach the backend",
      message: "The API is not responding. It may be starting up, or the connection dropped.",
    };
  }
  if (error.status === 401) {
    return {
      title: "Session expired",
      message: "Your session is no longer valid. Sign in again to continue.",
    };
  }
  if (error.status === 403) {
    const body = error.body;
    const message =
      body && typeof body === "object" && "error" in body
        ? (body as { error?: { message?: unknown } }).error?.message
        : undefined;
    return {
      title: "Permission denied",
      message: typeof message === "string" ? message : error.message,
    };
  }
  if (error.status >= 500) {
    return {
      title: "The backend returned an error",
      message: `The server responded with ${error.status}. This is a problem on the API side.`,
    };
  }
  return { title: "Could not load this data", message: error.message };
}

/** The server's own correlation id for this failure, from `{ error: { requestId } }`. */
export function requestIdOf(error: ApiError | null): string | null {
  const body = error?.body;
  if (body && typeof body === "object" && "error" in body) {
    const requestId = (body as { error?: { requestId?: unknown } }).error?.requestId;
    if (typeof requestId === "string") return requestId;
  }
  return null;
}

/**
 * Error toast with the plain-language cause plus the server's requestId, so
 * a support request ("it failed") can be matched to a server log line.
 */
export function notifyApiError(error: unknown): void {
  const apiError = toApiError(error);
  const { message } = describeApiError(apiError);
  const requestId = requestIdOf(apiError);
  notify.error(requestId ? `${message} (Ref: ${requestId})` : message);
}
