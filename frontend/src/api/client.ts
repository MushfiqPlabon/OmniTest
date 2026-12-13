import createClient from "openapi-fetch";
import { trackFlightStart } from "@/state/network";
import type { components, paths } from "./schema";

const rawEnvUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() ?? "";
const API_ORIGIN = rawEnvUrl.replace(/\/api\/v1\/?$/, "").replace(/\/+$/, "");
const RETRY_STATUSES = new Set([502, 503, 504]);

export class ApiError extends Error {
  status: number;
  code: string;
  details: Record<string, unknown>;

  constructor(status: number, message: string, code = "api_error", details: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let authTokenGetter: () => string | null = () => null;
let unauthorizedHandler: () => void = () => {};

export function configureApiAuth(getToken: () => string | null, onUnauthorized: () => void): void {
  authTokenGetter = getToken;
  unauthorizedHandler = onUnauthorized;
}

function sleep(ms: number, signal?: AbortSignal | null): Promise<void> {
  if (signal?.aborted) return Promise.reject(new DOMException("Aborted", "AbortError"));
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

async function resilientFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const method = (input instanceof Request ? input.method : (init?.method ?? "GET")).toUpperCase();
  const signal = input instanceof Request ? input.signal : init?.signal;
  const maxRetries = method === "GET" ? 2 : 0;
  const end = trackFlightStart();
  try {
    for (let attempt = 0; ; attempt += 1) {
      const req = input instanceof Request && maxRetries > 0 ? input.clone() : input;
      try {
        const res = await fetch(req, init);
        if (RETRY_STATUSES.has(res.status) && attempt < maxRetries) {
          await sleep(2000 * 2 ** attempt, signal);
          continue;
        }
        return res;
      } catch (err) {
        if (attempt >= maxRetries || signal?.aborted) throw err;
        await sleep(2000 * 2 ** attempt, signal);
      }
    }
  } finally {
    end();
  }
}

export const api = createClient<paths>({ baseUrl: API_ORIGIN, fetch: resilientFetch });

api.use({
  onRequest({ request }) {
    const token = authTokenGetter();
    if (token && !request.headers.has("Authorization")) {
      request.headers.set("Authorization", `Bearer ${token}`);
    }
    return request;
  },
});

function formatApiFailure(status: number, rawError: unknown, fallbackPrefix: string): ApiError {
  const errObj = rawError as
    | { message?: string; detail?: string; error?: string; details?: Record<string, unknown> }
    | undefined;
  let message = errObj?.message || errObj?.detail || `${fallbackPrefix} (${status})`;
  const fieldErrors = Array.isArray(errObj?.details?.errors) ? errObj.details.errors : [];
  if (status === 422 && fieldErrors.length > 0) {
    const first = fieldErrors[0] as { loc?: unknown[]; msg?: string };
    const field = Array.isArray(first?.loc) ? first.loc.filter((s) => s !== "body").join(".") : "";
    if (first?.msg) message = field ? `${field}: ${first.msg}` : first.msg;
  }
  return new ApiError(status, message, errObj?.error ?? "http_error", errObj?.details ?? {});
}

export async function unwrap<T>(
  promise: Promise<{ data?: T; error?: unknown; response: Response }>,
  skipAutoSignout = false,
): Promise<T> {
  const { data, error, response } = await promise;
  if (response.ok) return data as T;
  if (response.status === 401 && !skipAutoSignout) unauthorizedHandler();
  throw formatApiFailure(response.status, error, "Request failed");
}

export async function uploadMaterialFile(formData: FormData): Promise<components["schemas"]["MaterialResponse"]> {
  const headers = new Headers();
  const token = authTokenGetter();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await resilientFetch(`${API_ORIGIN}/api/v1/materials/upload`, {
    method: "POST",
    headers,
    body: formData,
  });
  const body = await response.json().catch(() => ({}));
  if (response.ok) return body as components["schemas"]["MaterialResponse"];
  if (response.status === 401) unauthorizedHandler();
  throw formatApiFailure(response.status, body, "Upload failed");
}

export type Schemas = components["schemas"];
