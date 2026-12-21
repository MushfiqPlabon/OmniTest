import "@/styles/tokens.css";
import "@/styles/glass.css";
import "@/styles/reading.css";
import "@/styles/print.css";
import { createRouter, defineRoutes, intentPreload } from "@solidjs/router";
import { render } from "@solidjs/web";
import { createMemo, Errored, isPending, Loading, lazy, onSettled, Show } from "solid-js";
import { AdminGuard } from "@/components/admin/AdminGuard";
import { AppShell } from "@/components/AppShell";
import { PublicHeader } from "@/components/landing/PublicHeader";
import { ErrorBanner, LoadingSkeleton } from "@/components/States";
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
const LandingPage = lazy(() => import("@/pages/LandingPage"), { export: "LandingPage" });
const MaterialsPage = lazy(() => import("@/pages/MaterialsPage"), { export: "MaterialsPage" });
const QuizzesPage = lazy(() => import("@/pages/QuizzesPage"), { export: "QuizzesPage" });
const ResetPasswordPage = lazy(() => import("@/pages/ResetPasswordPage"), { export: "ResetPasswordPage" });
const ReviewPage = lazy(() => import("@/pages/ReviewPage"), { export: "ReviewPage" });
const SettingsPage = lazy(() => import("@/pages/SettingsPage"), { export: "SettingsPage" });
const VerifyEmailPage = lazy(() => import("@/pages/VerifyEmailPage"), { export: "VerifyEmailPage" });

function HomeRoute() {
  const auth = useAuth();
  return <Show when={auth.isAdmin()} fallback={<ChatPage />}><AdminPage /></Show>;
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

const PublicRouter = createRouter({
  preloadLinks: intentPreload(),
  routes: defineRoutes([
    { path: "/", component: LandingPage },
    { path: "/pricing", component: LandingPage },
    { path: "/login", component: AuthPage },
    { path: "/register", component: AuthPage },
    { path: "/verify-email", component: VerifyEmailPage },
    { path: "/reset-password", component: ResetPasswordPage },
    { path: "*", component: LandingPage },
  ]),
});

function SignedOutView() {
  const auth = useAuth();
  const signingIn = createMemo(() => isPending(() => auth.user()));
  return (
    <PublicRouter>
      {(p) => (
        <div aria-busy={signingIn() ? "true" : "false"} class="mx-auto flex min-h-dvh max-w-7xl flex-col px-4 pt-3 pb-10 sm:px-6">
          <PublicHeader busy={signingIn()} />
          <main class="flex-1">
            <Loading fallback={<LoadingSkeleton label="Loading page..." rows={3} />}>{p.children}</Loading>
          </main>
        </div>
      )}
    </PublicRouter>
  );
}

function Workspace() {
  const auth = useAuth();
  return (
    <Errored fallback={(err, reset) => <div class="mx-auto max-w-2xl p-6"><ErrorBanner error={err()} onRetry={reset} /></div>}>
      <Loading fallback={<div class="mx-auto max-w-4xl p-6"><LoadingSkeleton label="Restoring session..." rows={3} /></div>}>
        <Show when={auth.user()} fallback={<SignedOutView />}>
          <AppRouter>{(p) => <AppShell><Loading fallback={<LoadingSkeleton label="Loading view..." rows={4} />}>{p.children}</Loading></AppShell>}</AppRouter>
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
