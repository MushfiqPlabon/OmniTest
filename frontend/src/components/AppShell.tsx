import { CreditCard, GraduationCap, LogOut, Menu, Search, ShieldCheck } from "@lucide/solid";
import { useLocation, useNavigate } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import { createEffect, createSignal, Show } from "solid-js";
import { VerifyEmailBanner } from "@/components/auth/VerifyEmailBanner";
import { CommandPalette } from "@/components/CommandPalette";
import { GlassDialog } from "@/components/GlassDialog";
import { NavLinks } from "@/components/NavLinks";
import { ThemeToggle } from "@/components/ThemeToggle";
import { loadDeck } from "@/lib/srsDeck";
import { setStorageUserScope } from "@/lib/storage";
import { useAuth } from "@/state/auth";

function transitionNav(runNav: () => void) {
  const vt = document.startViewTransition(runNav);
  vt.finished.catch(() => {}).finally(() => document.getElementById("page-heading")?.focus());
}

function ShellToolbar(props: {
  homePath: string;
  isAdmin: boolean;
  plan: string;
  pathname: string;
  userLabel: string;
  onOpenDrawer: () => void;
  onOpenCmd: () => void;
  onNavigate: (href: string) => void;
  onLogout: () => void;
}) {
  return (
    <header class={["glass-surface sticky top-3 z-30 mb-6 flex items-center justify-between gap-3 rounded-2xl px-4 py-2.5", props.isAdmin ? "border-t-2 border-t-accent" : ""]}>
      <div class="flex items-center gap-3">
        <button type="button" aria-label="Open navigation menu" class="glass-btn rounded-xl border border-edge p-2 text-ink lg:hidden" onClick={() => props.onOpenDrawer()}>
          <Menu class="h-4 w-4" />
        </button>
        <a href={props.homePath} onClick={(e) => { e.preventDefault(); props.onNavigate(props.homePath); }} class="flex items-center gap-2 font-display text-base font-bold text-ink">
          <GraduationCap class="h-5 w-5 text-brand" />
          <span>OmniTest</span>
        </a>
        <Show when={props.isAdmin}>
          <span class="hidden rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-accent sm:inline-flex">ADMIN</span>
        </Show>
      </div>
      <nav aria-label="Workspace sections" class="hidden items-center gap-1 lg:flex">
        <NavLinks isAdmin={props.isAdmin} pathname={props.pathname} onNavigate={props.onNavigate} />
      </nav>
      <div class="flex items-center gap-1.5">
        <button type="button" aria-label="Quick jump (Ctrl+K)" class="glass-btn hidden items-center gap-1.5 rounded-full border border-edge bg-surface/80 px-2.5 py-1 text-xs font-medium text-muted hover:text-ink sm:inline-flex" onClick={() => props.onOpenCmd()}>
          <Search class="h-3.5 w-3.5" /><kbd class="font-mono text-[10px]">Ctrl+K</kbd>
        </button>
        <a href="/billing" aria-label="Plans and billing" title="Plans & Billing" onClick={(e) => { e.preventDefault(); props.onNavigate("/billing"); }} class={["glass-btn inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-medium", props.pathname === "/billing" ? "border-brand bg-brand/15 text-brand" : "border-edge bg-surface/80 text-muted hover:text-ink"]}>
          <CreditCard class="h-3.5 w-3.5" /><span class="font-semibold uppercase">{props.plan}</span>
        </a>
        <a href="/settings" aria-label="Security settings" title="Account & 2FA Security" onClick={(e) => { e.preventDefault(); props.onNavigate("/settings"); }} class={["glass-btn inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs font-medium", props.pathname === "/settings" ? "border-brand bg-brand/15 text-brand" : "border-edge bg-surface/80 text-muted hover:text-ink"]}>
          <ShieldCheck class="h-3.5 w-3.5" /><span class="hidden xl:inline">Security</span>
        </a>
        <ThemeToggle />
        <span class="hidden rounded-full border border-edge bg-surface px-2.5 py-1 text-xs font-medium text-ink xl:inline-flex">{props.userLabel}</span>
        <button type="button" aria-label="Sign out" class="glass-btn inline-flex items-center gap-1 rounded-full border border-edge bg-surface/80 px-2.5 py-1.5 text-xs font-medium text-muted hover:text-danger" onClick={() => props.onLogout()}>
          <LogOut class="h-3.5 w-3.5" /><span class="hidden md:inline">Sign out</span>
        </button>
      </div>
    </header>
  );
}

export function AppShell(props: { children: JSX.Element }) {
  const auth = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = createSignal(false);
  const [cmdOpen, setCmdOpen] = createSignal(false);

  createEffect(
    () => auth.user()?.id ?? null,
    (uid) => {
      setStorageUserScope(uid);
      if (uid !== null) void loadDeck();
    },
  );

  const homePath = () => (auth.isAdmin() ? "/admin" : "/chat");
  const goTo = (href: string) => {
    setDrawerOpen(false);
    transitionNav(() => navigate(href));
  };
  const userLabel = () => `${auth.user()?.full_name ?? ""} · ${auth.user()?.role.toUpperCase() ?? ""}`;

  return (
    <div class="mx-auto flex min-h-dvh max-w-7xl flex-col px-4 pt-3 pb-10 sm:px-6">
      <ShellToolbar homePath={homePath()} isAdmin={auth.isAdmin()} plan={auth.user()?.plan ?? "free"} pathname={location.pathname} userLabel={userLabel()} onOpenDrawer={() => setDrawerOpen(true)} onOpenCmd={() => setCmdOpen(true)} onNavigate={goTo} onLogout={() => auth.logout()} />
      <GlassDialog open={drawerOpen()} title="Workspace Navigation" onClose={() => setDrawerOpen(false)}>
        <nav aria-label="Mobile navigation" class="flex flex-col gap-1.5">
          <NavLinks isAdmin={auth.isAdmin()} pathname={location.pathname} mobile onNavigate={goTo} />
          <a href="/billing" onClick={(e) => { e.preventDefault(); goTo("/billing"); }} class="glass-btn inline-flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-medium text-muted hover:bg-surface/80 hover:text-ink"><CreditCard class="h-4 w-4" /> Plans & Billing</a>
          <a href="/settings" onClick={(e) => { e.preventDefault(); goTo("/settings"); }} class="glass-btn inline-flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-medium text-muted hover:bg-surface/80 hover:text-ink"><ShieldCheck class="h-4 w-4" /> Security & 2FA</a>
        </nav>
      </GlassDialog>
      <CommandPalette open={cmdOpen()} isAdmin={auth.isAdmin()} onClose={() => setCmdOpen(false)} onOpenToggle={() => setCmdOpen((prev) => !prev)} onNavigate={goTo} />
      <main class="flex-1">
        <VerifyEmailBanner />
        {props.children}
      </main>
    </div>
  );
}
