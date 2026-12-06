import { createSignal } from "solid-js";
import { errorMessage } from "@/lib/format";
import { useToast } from "@/state/toast";

export function useConfirmDelete(onRemove: (id: number) => Promise<void>, fallbackErr = "Delete failed") {
  const toast = useToast();
  const [targetId, setTargetId] = createSignal<number | null>(null);
  const [deleting, setDeleting] = createSignal(false);

  const confirm = async () => {
    const id = targetId();
    if (id === null) return;
    setDeleting(true);
    try {
      await onRemove(id);
      setTargetId(null);
    } catch (err) {
      toast.push(errorMessage(err, fallbackErr), "error");
    } finally {
      setDeleting(false);
    }
  };

  return { targetId, setTargetId, deleting, confirm };
}
