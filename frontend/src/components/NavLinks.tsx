import {
  BarChart3,
  BookOpen,
  CheckSquare,
  Layers,
  LayoutDashboard,
  MessageSquare,
  PenTool,
  Users,
} from "@lucide/solid";
import { createMemo, For, Show } from "solid-js";
import { createSelectionMap } from "@/lib/format";
import { dueCount } from "@/lib/srsDeck";
import { ADMIN_ROUTE_META, STUDENT_ROUTE_META } from "@/state/commandRegistry";

const ROUTE_ICONS = {
  "nav-chat": MessageSquare,
  "nav-quizzes": CheckSquare,
  "nav-review": Layers,
  "nav-essays": PenTool,
  "nav-materials": BookOpen,
  "nav-analytics": BarChart3,
  "nav-admin": LayoutDashboard,
  "nav-students": Users,
  "nav-curr": BookOpen,
  "nav-rag": MessageSquare,
} as const;

export function NavLinks(props: {
  isAdmin: boolean;
  pathname: string;
  mobile?: boolean;
  onNavigate: (href: string) => void;
}) {
  const items = createMemo(() => (props.isAdmin ? ADMIN_ROUTE_META : STUDENT_ROUTE_META));
  const home = createMemo(() => (props.isAdmin ? "/admin" : "/chat"));
  const selected = createSelectionMap(() => (props.pathname === "/" ? home() : props.pathname));

  return (
    <For each={items()}>
      {(item) => {
        const Icon = ROUTE_ICONS[item.id as keyof typeof ROUTE_ICONS] ?? BookOpen;
        const active = () => Boolean(selected[item.path]);
        const activeCls = item.path.startsWith("/admin")
          ? "bg-accent text-brand-ink shadow-sm underline decoration-2 underline-offset-4"
          : "bg-brand text-brand-ink shadow-sm underline decoration-2 underline-offset-4";
        return (
          <a
            href={item.path}
            aria-current={active() ? "page" : undefined}
            onClick={(e) => {
              e.preventDefault();
              props.onNavigate(item.path);
            }}
            class={[
              "glass-btn inline-flex items-center gap-2 rounded-xl text-sm font-medium",
              props.mobile ? "px-3.5 py-2.5" : "px-3 py-1.5",
              active() ? activeCls : "text-muted hover:bg-surface/80 hover:text-ink",
            ]}
          >
            <Icon class="h-4 w-4" />
            <span>{item.navLabel}</span>
            <Show when={item.path === "/review" && dueCount() > 0}>
              <span class="rounded-full bg-accent px-1.5 py-0.5 font-mono text-[10px] leading-none font-semibold text-brand-ink tabular-nums">
                {dueCount()}
              </span>
            </Show>
          </a>
        );
      }}
    </For>
  );
}
