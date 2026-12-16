import { createSignal } from "solid-js";
import { errorMessage } from "@/lib/format";
import { useToast } from "@/state/toast";

export function useAsyncAction(fallbackError = "Request failed") {
  const toast = useToast();
  const [busy, setBusy] = createSignal(false);

  const run = async <T>(fn: () => Promise<T>, errorMsg = fallbackError): Promise<T | undefined> => {
    if (busy()) return undefined;
    setBusy(true);
    try {
      return await fn();
    } catch (err) {
      toast.push(errorMessage(err, errorMsg), "error");
      return undefined;
    } finally {
      setBusy(false);
    }
  };

  return { busy, run };
}
