import type { JSX } from "@solidjs/web";
import { createContext, createMemo, createSignal, untrack, useContext } from "solid-js";
import { ApiError, api, configureApiAuth, type Schemas, unwrap } from "@/api/client";
import { resetDueCount } from "@/lib/srsDeck";
import { readStorage, setStorageUserScope, writeStorage } from "@/lib/storage";
import { clearPaletteRegistry } from "@/state/commandRegistry";
import { useToast } from "@/state/toast";

const TOKEN_KEY = "omnitest_jwt";

export interface LoginStepResult {
  requires2fa: boolean;
  challengeToken?: string;
}

interface AuthContextValue {
  user: () => Schemas["UserResponse"] | null;
  isAdmin: () => boolean;
  login: (email: string, password: string) => Promise<LoginStepResult>;
  complete2fa: (challengeToken: string, code: string) => Promise<void>;
  register: (email: string, password: string, fullName: string) => Promise<void>;
  loginDemo: (role: "student" | "admin") => Promise<LoginStepResult>;
  refreshUser: () => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue>();

export function AuthProvider(props: { children: JSX.Element }) {
  const toast = useToast();
  const [token, setToken] = createSignal<string | null>(readStorage(TOKEN_KEY));
  const [refreshTick, setRefreshTick] = createSignal(0);

  const persistToken = (next: string | null) => {
    if (!next) {
      setStorageUserScope(null);
      resetDueCount();
      clearPaletteRegistry();
    }
    setToken(next);
    writeStorage(TOKEN_KEY, next);
  };

  const navigateAfterAuth = () => {
    const plan = new URLSearchParams(window.location.search).get("plan");
    if (plan === "pro" || plan === "unlimited") {
      window.history.replaceState(null, "", `/billing?plan=${plan}`);
      return;
    }
    if (window.location.pathname !== "/") {
      window.history.replaceState(null, "", "/");
    }
  };

  const resetHomeUrl = () => {
    if (window.location.pathname !== "/") window.history.replaceState(null, "", "/");
  };

  const logout = () => {
    if (untrack(token)) toast.push("Signed out.", "info");
    resetHomeUrl();
    persistToken(null);
  };

  configureApiAuth(
    () => untrack(token),
    () => {
      if (!untrack(token)) return;
      toast.push("Session expired. Please sign in again.", "error");
      resetHomeUrl();
      persistToken(null);
    },
  );

  const user = createMemo<Schemas["UserResponse"] | null>(async () => {
    refreshTick();
    if (!token()) return null;
    try {
      return await unwrap(api.GET("/api/v1/auth/me"));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return null;
      throw err;
    }
  });

  const isAdmin = createMemo(() => user()?.role === "admin");
  const refreshUser = () => setRefreshTick((n) => n + 1);

  const login = async (email: string, password: string): Promise<LoginStepResult> => {
    const data = await unwrap(api.POST("/api/v1/auth/login", { body: { email, password } }), true);
    if (data.requires_2fa && data.challenge_token) return { requires2fa: true, challengeToken: data.challenge_token };
    if (!data.access_token) throw new ApiError(500, "Missing access token in login response.");
    navigateAfterAuth();
    persistToken(data.access_token);
    toast.push(`Signed in as ${data.email}`, "success");
    return { requires2fa: false };
  };

  const complete2fa = async (challengeToken: string, code: string) => {
    const data = await unwrap(api.POST("/api/v1/auth/2fa/verify", { body: { challenge_token: challengeToken, code } }), true);
    navigateAfterAuth();
    persistToken(data.access_token);
    toast.push(`Signed in as ${data.email}`, "success");
  };

  const register = async (email: string, password: string, fullName: string) => {
    const data = await unwrap(api.POST("/api/v1/auth/register", { body: { email, password, full_name: fullName } }), true);
    navigateAfterAuth();
    persistToken(data.access_token);
    toast.push("Account created! Check your inbox to verify your email.", "success");
  };

  const loginDemo = async (role: "student" | "admin") =>
    login(role === "admin" ? "admin@omnitest.com" : "student@omnitest.com", role === "admin" ? "AdminPass123!" : "StudentPass123!");

  return (
    <AuthContext value={{ user, isAdmin, login, complete2fa, register, loginDemo, refreshUser, logout }}>
      {props.children}
    </AuthContext>
  );
}

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
