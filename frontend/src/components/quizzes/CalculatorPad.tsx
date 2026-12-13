import { Equal } from "@lucide/solid";
import { createSignal, For } from "solid-js";
import { CopyButton } from "@/components/CopyButton";

const KEYS = ["7", "8", "9", "/", "4", "5", "6", "*", "1", "2", "3", "-", "0", ".", "(", ")", "+", "^", "sqrt(", "pi"];

export function CalculatorPad() {
  const [expr, setExpr] = createSignal("");
  const [output, setOutput] = createSignal<string>("");
  const [error, setError] = createSignal<string>("");
  const [history, setHistory] = createSignal<{ expr: string; val: string }[]>([]);

  const evaluate = async (e?: Event) => {
    e?.preventDefault();
    const raw = expr().trim();
    if (!raw) return;
    setError("");
    try {
      const mod = await import("expr-eval");
      const ParserCtor = mod.Parser ?? (mod as unknown as { default?: { Parser: typeof mod.Parser } }).default?.Parser;
      const val = String(ParserCtor.evaluate(raw));
      setOutput(val);
      setHistory((prev) => [{ expr: raw, val }, ...prev].slice(0, 5));
    } catch {
      setError("Invalid expression — check parentheses or operators.");
    }
  };

  return (
    <div class="space-y-3">
      <form onSubmit={evaluate} class="space-y-2">
        <div class="flex gap-2">
          <input
            type="text"
            value={expr()}
            aria-label="Calculator expression"
            placeholder="e.g. (3^2 + 4^2)^(1/2) or 2+2*5…"
            onInput={(e) => setExpr(e.currentTarget.value)}
            class="flex-1 rounded-xl border border-edge bg-canvas px-3 py-2 font-mono text-sm text-ink placeholder:text-muted"
          />
          <button
            type="submit"
            aria-label="Evaluate expression"
            class="glass-btn inline-flex items-center gap-1 rounded-xl bg-brand px-3.5 py-2 text-xs font-semibold text-brand-ink"
          >
            <Equal class="h-4 w-4" /> Calc
          </button>
        </div>
        {error() && <p class="text-xs text-danger">{error()}</p>}
        {output() && (
          <div class="flex items-center justify-between rounded-xl border border-edge bg-surface px-3 py-2">
            <span class="font-mono text-base font-bold text-brand tabular-nums">= {output()}</span>
            <CopyButton text={output()} label="Copy calculator result" />
          </div>
        )}
      </form>

      <div class="grid grid-cols-5 gap-1.5">
        <For each={KEYS}>
          {(k) => (
            <button
              type="button"
              onClick={() => setExpr((prev) => `${prev}${k}`)}
              class="rounded-lg border border-edge bg-canvas py-1.5 font-mono text-xs font-medium text-ink hover:border-brand"
            >
              {k}
            </button>
          )}
        </For>
      </div>

      <div class="flex items-center justify-between text-[11px] text-muted">
        <button type="button" class="hover:text-ink" onClick={() => setExpr("")}>
          Clear input
        </button>
        <span>Functions: sqrt, sin, cos, tan, log, abs</span>
      </div>

      {history().length > 0 && (
        <div class="space-y-1 border-t border-edge pt-2 text-xs">
          <p class="font-medium text-muted">Recent</p>
          <For each={history()}>
            {(row) => (
              <button
                type="button"
                onClick={() => setExpr(row.expr)}
                class="flex w-full justify-between rounded px-1.5 py-0.5 font-mono text-ink hover:bg-canvas"
              >
                <span class="truncate">{row.expr}</span>
                <span class="font-semibold text-brand tabular-nums">= {row.val}</span>
              </button>
            )}
          </For>
        </div>
      )}
    </div>
  );
}
