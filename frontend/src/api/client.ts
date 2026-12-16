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
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let authTokenGetter: () => string | null = () => null;
let unauthorizedHandler: () => void = () => {};

export const getAuthToken = (): string | null => authTokenGetter();
export const apiOrigin = (): string => API_ORIGIN;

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

const strVal = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);

function formatApiFailure(status: number, rawError: unknown): ApiError {
  const errObj = isRecord(rawError) ? rawError : undefined;
  const code = strVal(errObj?.error);
  const fieldMsg = status === 422 && errObj ? firstValidationError(errObj) : null;
  const msg = fieldMsg ?? strVal(errObj?.message) ?? strVal(errObj?.detail) ?? `Request failed (${status})`;
  return new ApiError(status, msg, code);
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
