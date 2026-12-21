import type { JSX } from "@solidjs/web";
import { Show } from "solid-js";
import { EmptyState } from "@/components/States";
import { useAuth } from "@/state/auth";

export function AdminGuard(props: { children?: JSX.Element }) {
  const auth = useAuth();
  return (
    <Show
      when={auth.isAdmin()}
      fallback={
        <EmptyState
          title="Administrator access required"
          message="Sign in with an admin account to view institutional oversight tools."
        />
      }
    >
      {props.children}
    </Show>
  );
}
