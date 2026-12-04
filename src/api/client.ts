import createClient from "openapi-fetch";
import { trackFlightStart } from "@/state/network";
import type { components, paths } from "./schema";

const rawEnvUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() ?? "";
export const API_ORIGIN = rawEnvUrl.replace(/\/api\/v1\/?$/, "").replace(/\/+$/, "");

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

const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

async function resilientFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const method = (input instanceof Request ? input.method : (init?.method ?? "GET")).toUpperCase();
  const maxRetries = method === "GET" ? 2 : 0;
  const end = trackFlightStart();
  try {
    for (let attempt = 0; ; attempt += 1) {
      const req = input instanceof Request && maxRetries > 0 ? input.clone() : input;
      try {
        const res = await fetch(req, init);
        if ((res.status === 502 || res.status === 503) && attempt < maxRetries) {
          await sleep(2000 * 2 ** attempt);
          continue;
        }
        return res;
      } catch (err) {
        if (attempt >= maxRetries || (input instanceof Request && input.signal?.aborted)) throw err;
        await sleep(2000 * 2 ** attempt);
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

export async function unwrap<T>(
  promise: Promise<{ data?: T; error?: unknown; response: Response }>,
  skipAutoSignout = false,
): Promise<T> {
  const { data, error, response } = await promise;
  if (response.ok) return data as T;
  if (response.status === 401 && !skipAutoSignout) unauthorizedHandler();
  const errObj = error as
    | { message?: string; detail?: string; error?: string; details?: Record<string, unknown> }
    | undefined;
  throw new ApiError(
    response.status,
    errObj?.message || errObj?.detail || `Request failed (${response.status})`,
    errObj?.error ?? "http_error",
    errObj?.details ?? {},
  );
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
  throw new ApiError(response.status, body.message || body.detail || `Upload failed (${response.status})`, body.error);
}

export type Schemas = components["schemas"];
