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
import { dueCount } from "@/lib/srsDeck";
import { prefetchRoute } from "@/state/prefetch";

const STUDENT_NAV = [
  { path: "/chat", label: "AI Tutor", icon: MessageSquare },
  { path: "/quizzes", label: "Quizzes", icon: CheckSquare },
  { path: "/review", label: "Review", icon: Layers },
  { path: "/essays", label: "Essays", icon: PenTool },
  { path: "/materials", label: "Study Library", icon: BookOpen },
  { path: "/analytics", label: "Analytics", icon: BarChart3 },
];

const ADMIN_NAV = [
  { path: "/admin", label: "Overview", icon: LayoutDashboard },
  { path: "/admin/students", label: "Students", icon: Users },
  { path: "/admin/curriculum", label: "Curriculum", icon: BookOpen },
  { path: "/chat", label: "RAG Tutor", icon: MessageSquare },
];

export function NavLinks(props: {
  isAdmin: boolean;
  pathname: string;
  mobile?: boolean;
  onNavigate: (href: string) => void;
}) {
  const items = createMemo(() => (props.isAdmin ? ADMIN_NAV : STUDENT_NAV));
  const home = () => (props.isAdmin ? "/admin" : "/chat");
  const isActive = (path: string) => props.pathname === path || (props.pathname === "/" && path === home());

  return (
    <For each={items()}>
      {(item) => {
        const Icon = item.icon;
        const activeCls = item.path.startsWith("/admin")
          ? "bg-accent text-brand-ink shadow-sm underline decoration-2 underline-offset-4"
          : "bg-brand text-brand-ink shadow-sm underline decoration-2 underline-offset-4";
        return (
          <a
            href={item.path}
            aria-current={isActive(item.path) ? "page" : undefined}
            onMouseEnter={() => prefetchRoute(item.path, props.isAdmin)}
            onFocus={() => prefetchRoute(item.path, props.isAdmin)}
            onClick={(e) => {
              e.preventDefault();
              props.onNavigate(item.path);
            }}
            class={[
              "glass-btn inline-flex items-center gap-2 rounded-xl text-sm font-medium",
              props.mobile ? "px-3.5 py-2.5" : "px-3 py-1.5",
              isActive(item.path) ? activeCls : "text-muted hover:bg-surface/80 hover:text-ink",
            ]}
          >
            <Icon class="h-4 w-4" />
            <span>{item.label}</span>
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
