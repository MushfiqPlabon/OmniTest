import { createSignal } from "solid-js";
import { errorMessage } from "@/lib/format";
import { useToast } from "@/state/toast";

export function useAsyncAction(
  fallbackError = "Request failed",
  opts: { inlineError?: boolean } = {},
) {
  const toast = useToast();
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  const run = async <T>(fn: () => Promise<T>, errorMsg = fallbackError): Promise<T | undefined> => {
    if (busy()) return undefined;
    setBusy(true);
    setError(null);
    try {
      return await fn();
    } catch (err) {
      const msg = errorMessage(err, errorMsg);
      if (opts.inlineError) setError(msg);
      else toast.push(msg, "error");
      return undefined;
    } finally {
      setBusy(false);
    }
  };

  return { busy, error, setError, run };
}
