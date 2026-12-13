import { Download } from "@lucide/solid";
import {
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  type ChartConfiguration,
  DoughnutController,
  Filler,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  RadarController,
  RadialLinearScale,
  ScatterController,
  Tooltip,
} from "chart.js";
import { createEffect, createSignal } from "solid-js";
import { resolvedScheme } from "@/state/theme";

Chart.register(
  LineController,
  BarController,
  DoughnutController,
  ScatterController,
  RadarController,
  LinearScale,
  CategoryScale,
  RadialLinearScale,
  PointElement,
  LineElement,
  BarElement,
  ArcElement,
  Legend,
  Tooltip,
  Filler,
);

export function ScoreChart(props: {
  title: string;
  buildConfig: (isDark: boolean) => ChartConfiguration;
  heightClass?: string;
}) {
  const [canvas, setCanvas] = createSignal<HTMLCanvasElement>();

  createEffect(
    () => ({ el: canvas(), cfg: props.buildConfig(resolvedScheme() === "dark") }),
    ({ el, cfg }) => {
      if (!el) return;
      const instance = new Chart(el, cfg);
      return () => instance.destroy();
    },
  );

  const downloadPng = () => {
    const el = canvas();
    if (!el) return;
    const url = el.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url;
    a.download = `${props.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`;
    a.click();
  };

  return (
    <div class="reading-surface rounded-2xl p-5">
      <div class="mb-3 flex items-center justify-between gap-2">
        <h3 class="text-sm font-semibold text-ink">{props.title}</h3>
        <button
          type="button"
          aria-label={`Download ${props.title} as PNG`}
          title="Save chart PNG"
          onClick={downloadPng}
          class="no-print rounded-lg border border-edge bg-surface p-1.5 text-muted hover:text-ink"
        >
          <Download class="h-3.5 w-3.5" />
        </button>
      </div>
      <div class={["relative w-full", props.heightClass ?? "h-64"]}>
        <canvas ref={setCanvas} aria-label={props.title} />
      </div>
    </div>
  );
}
