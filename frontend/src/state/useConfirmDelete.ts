import { createSignal } from "solid-js";
import { useAsyncAction } from "@/state/useAsyncAction";

export function useConfirmDelete<T = number>(onRemove: (target: T) => Promise<void>, fallbackErr = "Delete failed") {
  const [target, setTarget] = createSignal<T | null>(null);
  const { busy: deleting, run } = useAsyncAction(fallbackErr);

  const confirm = async () => {
    const current = target();
    if (current === null) return;
    await run(async () => {
      await onRemove(current);
      setTarget(null);
    });
  };

  return { targetId: target, setTargetId: setTarget, deleting, confirm };
}
