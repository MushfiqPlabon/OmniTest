import { Eye, MessageSquare, Trash2 } from "@lucide/solid";
import { useNavigate } from "@solidjs/router";
import { createMemo, createSignal, For, onSettled, Show } from "solid-js";
import type { Grade } from "ts-fsrs";
import { previewIntervals, type SrsCardEntry } from "@/lib/srsDeck";

export function FlashcardDeck(props: {
  cards: SrsCardEntry[];
  onRate: (id: string, grade: Grade) => void;
  onRemove: (id: string) => void;
}) {
  const navigate = useNavigate();
  const [flipped, setFlipped] = createSignal(false);
  const current = () => props.cards[0];

  const handleRate = (grade: Grade) => {
    const c = current();
    if (!c) return;
    setFlipped(false);
    props.onRate(c.id, grade);
  };

  onSettled(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (!current() || (tag && ["INPUT", "TEXTAREA", "SELECT"].includes(tag))) return;
      if (e.code === "Space") {
        e.preventDefault();
        setFlipped((v) => !v);
      } else if (flipped() && /^[1-4]$/.test(e.key)) {
        const opts = previewIntervals(current().card);
        const pick = opts[Number(e.key) - 1];
        if (pick) handleRate(pick.grade);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <Show when={current()} keyed>
      {(card) => {
        const intervals = createMemo(() => previewIntervals(card.card));
        return (
          <div class="reading-surface mx-auto max-w-2xl space-y-5 rounded-2xl p-6">
            <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
              <div class="flex items-center gap-2">
                <span class="rounded-full bg-brand/15 px-2.5 py-0.5 font-medium text-brand">{card.subject}</span>
                <span>{card.quizTitle}</span>
              </div>
              <button
                type="button"
                aria-label="Remove card from deck"
                onClick={() => {
                  setFlipped(false);
                  props.onRemove(card.id);
                }}
                class="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-muted hover:text-danger"
              >
                <Trash2 class="h-3.5 w-3.5" /> Remove
              </button>
            </div>

            <div class="space-y-3 rounded-xl border border-edge bg-canvas p-5">
              <p class="text-base font-semibold leading-relaxed text-ink">{card.prompt}</p>
              <Show when={flipped()}>
                <div class="space-y-2 border-t border-edge pt-3 text-sm">
                  <p class="text-xs text-muted">
                    Your answer: <span class="font-mono text-danger">{card.studentAnswer || "—"}</span> · Correct:{" "}
                    <span class="font-mono font-semibold text-ok">{card.correctAnswer}</span>
                  </p>
                  <Show when={card.explanation}>
                    <p class="text-xs leading-relaxed text-muted">{card.explanation}</p>
                  </Show>
                  <button
                    type="button"
                    onClick={() =>
                      navigate(`/chat?prompt=${encodeURIComponent(`Explain this missed question: ${card.prompt}`)}`)
                    }
                    class="inline-flex items-center gap-1 rounded-lg bg-brand/15 px-2.5 py-1 text-xs font-medium text-brand hover:underline"
                  >
                    <MessageSquare class="h-3 w-3" /> Ask Tutor
                  </button>
                </div>
              </Show>
            </div>

            <Show
              when={flipped()}
              fallback={
                <div class="flex items-center justify-between gap-2">
                  <span class="text-xs text-muted">Press Space or click to reveal answer</span>
                  <button
                    type="button"
                    onClick={() => setFlipped(true)}
                    class="glass-btn inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-brand-ink"
                  >
                    <Eye class="h-4 w-4" /> Show Answer
                  </button>
                </div>
              }
            >
              <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <For each={intervals()}>
                  {(opt, i) => (
                    <button
                      type="button"
                      onClick={() => handleRate(opt.grade)}
                      class="glass-btn rounded-xl border border-edge bg-surface px-3 py-2 text-left text-xs hover:border-brand"
                    >
                      <span class="block font-semibold text-ink">
                        {i() + 1}. {opt.label}
                      </span>
                      <span class="font-mono text-[11px] text-muted">{opt.hint}</span>
                    </button>
                  )}
                </For>
              </div>
            </Show>
          </div>
        );
      }}
    </Show>
  );
}
