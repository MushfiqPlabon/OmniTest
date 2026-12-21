import { CheckCircle2, Layers } from "@lucide/solid";
import { createMemo, createSignal, refresh, Show } from "solid-js";
import type { Grade } from "ts-fsrs";
import { PageHeader } from "@/components/PageHeader";
import { FlashcardDeck } from "@/components/review/FlashcardDeck";
import { AsyncBoundary, EmptyState } from "@/components/States";
import { isDue, loadDeck, rateDeckCard, removeDeckCard, type SrsCardEntry } from "@/lib/srsDeck";

export function ReviewPage() {
  const [overrideDeck, setOverrideDeck] = createSignal<SrsCardEntry[] | null>(null);
  const deckQuery = createMemo(async () => loadDeck());
  const deck = () => overrideDeck() ?? deckQuery();
  const dueCards = createMemo(() => {
    const nowMs = Date.now();
    return deck().filter((c) => isDue(c, nowMs));
  });

  const onRate = async (id: string, grade: Grade) => setOverrideDeck(await rateDeckCard(id, grade));
  const onRemove = async (id: string) => setOverrideDeck(await removeDeckCard(id));

  return (
    <div class="space-y-6">
      <PageHeader
        title="Mistake Notebook"
        subtitle="Missed quiz questions automatically enter your FSRS spaced-repetition deck."
        icon={<Layers class="h-6 w-6 text-brand" />}
        actions={
          <AsyncBoundary fallback={null}>
            <div class="rounded-full border border-edge bg-surface px-3.5 py-1.5 font-mono text-xs text-ink tabular-nums">
              {dueCards().length} due · {deck().length} total
            </div>
          </AsyncBoundary>
        }
      />

      <AsyncBoundary label="Loading review deck..." rows={2} onRetry={() => void refresh(deckQuery)}>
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
                <a href="/quizzes" class="glass-btn inline-block rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-brand-ink">
                  Go to Quizzes
                </a>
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
      </AsyncBoundary>
    </div>
  );
}
