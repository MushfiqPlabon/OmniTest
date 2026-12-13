import { CheckCircle2, Layers } from "@lucide/solid";
import { useNavigate } from "@solidjs/router";
import { createMemo, createSignal, onSettled, Show } from "solid-js";
import type { Grade } from "ts-fsrs";
import { FlashcardDeck } from "@/components/review/FlashcardDeck";
import { EmptyState, LoadingSkeleton } from "@/components/States";
import { isDue, loadDeck, rateDeckCard, removeDeckCard, type SrsCardEntry } from "@/lib/srsDeck";

export function ReviewPage() {
  const navigate = useNavigate();
  const [deck, setDeck] = createSignal<SrsCardEntry[]>([]);
  const [loaded, setLoaded] = createSignal(false);

  onSettled(() => {
    void loadDeck().then((items) => {
      setDeck(items);
      setLoaded(true);
    });
  });

  const dueCards = createMemo(() => {
    const nowMs = Date.now();
    return deck().filter((c) => isDue(c, nowMs));
  });

  const onRate = async (id: string, grade: Grade) => {
    const next = await rateDeckCard(id, grade);
    setDeck(next);
  };

  const onRemove = async (id: string) => {
    const next = await removeDeckCard(id);
    setDeck(next);
  };

  return (
    <div class="space-y-6">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1
            id="page-heading"
            tabindex="-1"
            class="flex items-center gap-2 text-2xl font-bold text-ink focus:outline-none"
          >
            <Layers class="h-6 w-6 text-brand" /> Mistake Notebook
          </h1>
          <p class="text-sm text-muted">Missed quiz questions automatically enter your FSRS spaced-repetition deck.</p>
        </div>
        <Show when={loaded()}>
          <div class="rounded-full border border-edge bg-surface px-3.5 py-1.5 font-mono text-xs text-ink tabular-nums">
            {dueCards().length} due · {deck().length} total
          </div>
        </Show>
      </div>

      <Show when={loaded()} fallback={<LoadingSkeleton label="Loading review deck..." rows={2} />}>
        <Show
          when={deck().length > 0}
          fallback={
            <EmptyState
              title="No review cards yet"
              message="Complete a practice quiz — any incorrect questions are saved here automatically."
            />
          }
        >
          <Show
            when={dueCards().length > 0}
            fallback={
              <div class="reading-surface mx-auto max-w-lg space-y-3 rounded-2xl p-6 text-center">
                <CheckCircle2 class="mx-auto h-8 w-8 text-ok" />
                <h2 class="text-lg font-bold text-ink">All caught up</h2>
                <p class="text-xs text-muted">
                  You reviewed every due card in your {deck().length}-card notebook. Practice a new quiz to add more.
                </p>
                <button
                  type="button"
                  onClick={() => navigate("/quizzes")}
                  class="glass-btn rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-brand-ink"
                >
                  Go to Quizzes
                </button>
              </div>
            }
          >
            <FlashcardDeck
              cards={dueCards()}
              onRate={(id, g) => void onRate(id, g)}
              onRemove={(id) => void onRemove(id)}
            />
          </Show>
        </Show>
      </Show>
    </div>
  );
}
