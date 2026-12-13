import { createSignal } from "solid-js";
import { errorMessage } from "@/lib/format";
import { useToast } from "@/state/toast";

export function useConfirmDelete<T = number>(onRemove: (target: T) => Promise<void>, fallbackErr = "Delete failed") {
  const toast = useToast();
  const [target, setTarget] = createSignal<T | null>(null);
  const [deleting, setDeleting] = createSignal(false);

  const confirm = async () => {
    const current = target();
    if (current === null) return;
    setDeleting(true);
    try {
      await onRemove(current);
      setTarget(null);
    } catch (err) {
      toast.push(errorMessage(err, fallbackErr), "error");
    } finally {
      setDeleting(false);
    }
  };

  return { targetId: target, setTargetId: setTarget, deleting, confirm };
}
