import "@/styles/tokens.css";
import "@/styles/glass.css";
import "@/styles/reading.css";
import "@/styles/print.css";
import { GraduationCap } from "@lucide/solid";
import { createRouter, defineRoutes, intentPreload } from "@solidjs/router";
import { render } from "@solidjs/web";
import { Errored, isPending, Loading, lazy, createMemo, onSettled, Show } from "solid-js";
import { AdminGuard } from "@/components/admin/AdminGuard";
import { AppShell } from "@/components/AppShell";
import { ErrorBanner, LoadingSkeleton } from "@/components/States";
import { ThemeToggle } from "@/components/ThemeToggle";
import { ToastHost } from "@/components/ToastHost";
import { WakeupBanner } from "@/components/WakeupBanner";
import { AuthProvider, useAuth } from "@/state/auth";
import { bindNetworkStatusListeners } from "@/state/network";
import { initThemeSync } from "@/state/theme";
import { ToastProvider } from "@/state/toast";

const AdminCurriculumPage = lazy(() => import("@/pages/AdminCurriculumPage"), { export: "AdminCurriculumPage" });
const AdminPage = lazy(() => import("@/pages/AdminPage"), { export: "AdminPage" });
const AdminStudentsPage = lazy(() => import("@/pages/AdminStudentsPage"), { export: "AdminStudentsPage" });
const AnalyticsPage = lazy(() => import("@/pages/AnalyticsPage"), { export: "AnalyticsPage" });
const AuthPage = lazy(() => import("@/pages/AuthPage"), { export: "AuthPage" });
const BillingPage = lazy(() => import("@/pages/BillingPage"), { export: "BillingPage" });
const ChatPage = lazy(() => import("@/pages/ChatPage"), { export: "ChatPage" });
const EssaysPage = lazy(() => import("@/pages/EssaysPage"), { export: "EssaysPage" });
const MaterialsPage = lazy(() => import("@/pages/MaterialsPage"), { export: "MaterialsPage" });
const QuizzesPage = lazy(() => import("@/pages/QuizzesPage"), { export: "QuizzesPage" });
const ResetPasswordPage = lazy(() => import("@/pages/ResetPasswordPage"), { export: "ResetPasswordPage" });
const ReviewPage = lazy(() => import("@/pages/ReviewPage"), { export: "ReviewPage" });
const SettingsPage = lazy(() => import("@/pages/SettingsPage"), { export: "SettingsPage" });
const VerifyEmailPage = lazy(() => import("@/pages/VerifyEmailPage"), { export: "VerifyEmailPage" });

function HomeRoute() {
  const auth = useAuth();
  return (
    <Show when={auth.isAdmin()} fallback={<ChatPage />}>
      <AdminPage />
    </Show>
  );
}

const AppRouter = createRouter({
  preloadLinks: intentPreload(),
  routes: defineRoutes([
    { path: "/", component: HomeRoute },
    {
      path: "/admin",
      component: AdminGuard,
      children: [
        { path: "/", component: AdminPage },
        { path: "/students", component: AdminStudentsPage },
        { path: "/curriculum", component: AdminCurriculumPage },
      ],
    },
    { path: "/chat", component: ChatPage },
    { path: "/quizzes", component: QuizzesPage },
    { path: "/review", component: ReviewPage },
    { path: "/essays", component: EssaysPage },
    { path: "/materials", component: MaterialsPage },
    { path: "/analytics", component: AnalyticsPage },
    { path: "/billing", component: BillingPage },
    { path: "/settings", component: SettingsPage },
    { path: "/verify-email", component: VerifyEmailPage },
    { path: "/reset-password", component: ResetPasswordPage },
    { path: "*", component: HomeRoute },
  ]),
});

function SignedOutView() {
  const auth = useAuth();
  const signingIn = createMemo(() => isPending(() => auth.user()));
  return (
    <div
      aria-busy={signingIn() ? "true" : "false"}
      class="mx-auto flex min-h-dvh max-w-7xl flex-col px-4 pt-3 pb-10 sm:px-6"
    >
      <header class="glass-surface sticky top-3 z-30 mb-6 flex items-center justify-between gap-3 rounded-2xl px-4 py-2.5">
        <div class="flex items-center gap-2 font-display text-base font-bold text-ink">
          <GraduationCap class="h-5 w-5 text-brand" />
          <span>OmniTest</span>
          <Show when={signingIn()}>
            <span class="rounded-full bg-brand/15 px-2.5 py-0.5 text-xs font-medium text-brand">
              Opening workspace...
            </span>
          </Show>
        </div>
        <ThemeToggle />
      </header>
      <main class="flex-1">
        {window.location.pathname === "/verify-email" ? (
          <VerifyEmailPage />
        ) : window.location.pathname === "/reset-password" ? (
          <ResetPasswordPage />
        ) : (
          <AuthPage />
        )}
      </main>
    </div>
  );
}

function Workspace() {
  const auth = useAuth();
  return (
    <Errored
      fallback={(err, reset) => (
        <div class="mx-auto max-w-2xl p-6">
          <ErrorBanner error={err()} onRetry={reset} />
        </div>
      )}
    >
      <Loading
        fallback={
          <div class="mx-auto max-w-4xl p-6">
            <LoadingSkeleton label="Restoring session..." rows={3} />
          </div>
        }
      >
        <Show when={auth.user()} fallback={<SignedOutView />}>
          <AppRouter>
            {(p) => (
              <AppShell>
                <Loading fallback={<LoadingSkeleton label="Loading view..." rows={4} />}>{p.children}</Loading>
              </AppShell>
            )}
          </AppRouter>
        </Show>
      </Loading>
    </Errored>
  );
}

function App() {
  initThemeSync();
  onSettled(() => bindNetworkStatusListeners());
  return (
    <ToastProvider>
      <AuthProvider>
        <Workspace />
        <WakeupBanner />
        <ToastHost />
      </AuthProvider>
    </ToastProvider>
  );
}

const root = document.getElementById("root");
if (root) render(() => <App />, root);
