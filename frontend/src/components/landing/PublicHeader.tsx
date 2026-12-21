import { GraduationCap } from "@lucide/solid";
import { useNavigate } from "@solidjs/router";
import { Show } from "solid-js";
import { ThemeToggle } from "@/components/ThemeToggle";

export function PublicHeader(props: { busy?: boolean }) {
  const navigate = useNavigate();
  const scrollTo = (id: string) => {
    if (window.location.pathname !== "/" && window.location.pathname !== "/pricing") {
      navigate("/");
      setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth" }), 80);
      return;
    }
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <header class="glass-surface sticky top-3 z-30 mb-8 flex items-center justify-between gap-3 rounded-2xl px-4 py-2.5">
      <a href="/" class="flex items-center gap-2 font-display text-base font-bold text-ink">
        <GraduationCap class="h-5 w-5 text-brand" />
        <span>OmniTest</span>
        <Show when={props.busy}>
          <span class="rounded-full bg-brand/15 px-2.5 py-0.5 text-xs font-medium text-brand">Opening workspace...</span>
        </Show>
      </a>
      <nav aria-label="Public navigation" class="hidden items-center gap-5 text-xs font-medium text-muted sm:flex">
        <button type="button" onClick={() => scrollTo("features")} class="hover:text-ink">Features</button>
        <button type="button" onClick={() => scrollTo("pricing")} class="hover:text-ink">Pricing</button>
      </nav>
      <div class="flex items-center gap-2">
        <ThemeToggle />
        <a href="/login" class="glass-btn rounded-xl border border-edge bg-surface px-3.5 py-1.5 text-xs font-semibold text-ink">
          Sign In
        </a>
        <a href="/register" class="glass-btn rounded-xl bg-brand px-3.5 py-1.5 text-xs font-semibold text-brand-ink">
          Get Started
        </a>
      </div>
    </header>
  );
}
