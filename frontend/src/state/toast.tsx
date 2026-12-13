import type { JSX } from "@solidjs/web";
import { createContext, createSignal, onCleanup, useContext } from "solid-js";

type ToastTone = "info" | "success" | "error";

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

interface ToastContextValue {
  items: () => ToastItem[];
  push: (message: string, tone?: ToastTone) => void;
  dismiss: (id: number) => void;
}

const ToastContext = createContext<ToastContextValue>();

export function ToastProvider(props: { children: JSX.Element }) {
  const [items, setItems] = createSignal<ToastItem[]>([]);
  const timers = new Map<number, number>();
  let nextId = 1;

  const dismiss = (id: number) => {
    const timer = timers.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timers.delete(id);
    }
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  onCleanup(() => {
    for (const timer of timers.values()) window.clearTimeout(timer);
    timers.clear();
  });

  const push = (message: string, tone: ToastTone = "info") => {
    const id = nextId++;
    setItems((prev) => {
      const evicted = prev.length >= 4 ? prev.slice(0, prev.length - 3) : [];
      for (const old of evicted) {
        const t = timers.get(old.id);
        if (t !== undefined) {
          window.clearTimeout(t);
          timers.delete(old.id);
        }
      }
      return [...prev.slice(-3), { id, message, tone }];
    });
    timers.set(
      id,
      window.setTimeout(() => dismiss(id), 4200),
    );
  };

  return <ToastContext value={{ items, push, dismiss }}>{props.children}</ToastContext>;
}

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}
