import { Calculator, Sigma } from "@lucide/solid";
import { createSignal, Show } from "solid-js";
import { GlassDialog } from "@/components/GlassDialog";
import { MarkdownView } from "@/components/MarkdownView";
import { CalculatorPad } from "@/components/quizzes/CalculatorPad";

const FORMULA_MD = `
### Linear & Algebra
- **Slope:** $m = \\frac{y_2 - y_1}{x_2 - x_1}$, **Line:** $y = mx + b$
- **Quadratic Formula:** $x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$, **Vertex:** $x = -\\frac{b}{2a}$
- **Difference of Squares:** $a^2 - b^2 = (a - b)(a + b)$

### Geometry & Trigonometry
- **Circle:** $A = \\pi r^2$, $C = 2\\pi r$, $(x-h)^2 + (y-k)^2 = r^2$
- **Triangle:** $A = \\frac{1}{2}bh$, **Pythagorean:** $a^2 + b^2 = c^2$
- **SOH-CAH-TOA:** $\\sin\\theta = \\frac{\\text{opp}}{\\text{hyp}}$, $\\cos\\theta = \\frac{\\text{adj}}{\\text{hyp}}$, $\\tan\\theta = \\frac{\\text{opp}}{\\text{adj}}$

### Statistics & Percent
- **Percent Change:** $\\frac{\\text{new} - \\text{old}}{\\text{old}} \\times 100\\%$
- **Compound Growth:** $A = P(1 + r)^t$
`;

export function ExamToolsDrawer(props: { open: boolean; initialTab?: "calc" | "formulas"; onClose: () => void }) {
  const [tab, setTab] = createSignal<"calc" | "formulas">(() => props.initialTab ?? "calc");

  return (
    <GlassDialog open={props.open} title="Exam Reference & Calculator" onClose={() => props.onClose()}>
      <Show when={props.open}>
        <div class="space-y-4">
          <div class="inline-flex rounded-xl border border-edge bg-canvas p-1 text-xs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab() === "calc" ? "true" : "false"}
              onClick={() => setTab("calc")}
              class={[
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium",
                tab() === "calc" ? "bg-brand text-brand-ink" : "text-muted hover:text-ink",
              ]}
            >
              <Calculator class="h-3.5 w-3.5" /> Scientific Calculator
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab() === "formulas" ? "true" : "false"}
              onClick={() => setTab("formulas")}
              class={[
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium",
                tab() === "formulas" ? "bg-brand text-brand-ink" : "text-muted hover:text-ink",
              ]}
            >
              <Sigma class="h-3.5 w-3.5" /> Formula Sheet
            </button>
          </div>

          <Show when={tab() === "calc"} fallback={<MarkdownView content={FORMULA_MD} />}>
            <CalculatorPad />
          </Show>
        </div>
      </Show>
    </GlassDialog>
  );
}
