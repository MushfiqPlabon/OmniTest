import ky, { HTTPError } from "ky";
import createClient from "openapi-fetch";
import { isRecord } from "@/lib/format";
import { trackFlightStart } from "@/state/network";
import type { components, paths } from "./schema";

const rawEnvUrl = typeof import.meta.env.VITE_API_BASE_URL === "string" ? import.meta.env.VITE_API_BASE_URL.trim() : "";
const API_ORIGIN = rawEnvUrl.replace(/\/api\/v1\/?$/, "").replace(/\/+$/, "");

const httpClient = ky.create({
  retry: {
    limit: 2,
    methods: ["get"],
    statusCodes: [502, 503, 504],
    delay: (attemptCount) => 2000 * 2 ** (attemptCount - 1),
  },
  timeout: false,
});

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

let authTokenGetter: () => string | null = () => null;
let unauthorizedHandler: () => void = () => {};

export function configureApiAuth(getToken: () => string | null, onUnauthorized: () => void): void {
  authTokenGetter = getToken;
  unauthorizedHandler = onUnauthorized;
}

async function resilientFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const end = trackFlightStart();
  try {
    return await httpClient(input, init);
  } catch (err) {
    if (err instanceof HTTPError) return err.response;
    throw err;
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

function firstValidationError(errObj: Record<string, unknown>): string | null {
  const details = isRecord(errObj.details) ? errObj.details : null;
  const errors = Array.isArray(details?.errors) ? details.errors : [];
  const first = isRecord(errors[0]) ? errors[0] : null;
  if (!first || typeof first.msg !== "string" || !first.msg) return null;
  const field = Array.isArray(first.loc) ? first.loc.filter((s) => s !== "body").join(".") : "";
  return field ? `${field}: ${first.msg}` : first.msg;
}

function formatApiFailure(status: number, rawError: unknown): ApiError {
  const errObj = isRecord(rawError) ? rawError : null;
  if (status === 422 && errObj) {
    const fieldMsg = firstValidationError(errObj);
    if (fieldMsg) return new ApiError(status, fieldMsg);
  }
  const msg = typeof errObj?.message === "string" ? errObj.message : errObj?.detail;
  return new ApiError(status, typeof msg === "string" && msg ? msg : `Request failed (${status})`);
}

export async function unwrap<T>(
  promise: Promise<{ data?: T; error?: unknown; response: Response }>,
  skipAutoSignout = false,
): Promise<T> {
  const { data, error, response } = await promise;
  if (response.ok) return data as T;
  if (response.status === 401 && !skipAutoSignout) unauthorizedHandler();
  throw formatApiFailure(response.status, error);
}

export type Schemas = components["schemas"];
