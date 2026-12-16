import { For, Show } from "solid-js";
import type { Schemas } from "@/api/client";
import { EssayPromptCard } from "@/components/essays/EssayPromptCard";
import { FilterBar } from "@/components/FilterBar";
import { Pagination } from "@/components/Pagination";
import { AsyncBoundary, EmptyState } from "@/components/States";
import type { FilterState } from "@/components/FilterBar";

export function EssayPromptsView(props: {
  filters: FilterState;
  prompts: () => Schemas["Page_PromptResponse_"];
  isAdmin: boolean;
  onFilterChange: (patch: Partial<FilterState>) => void;
  onClearFilters: () => void;
  onPageChange: (p: number) => void;
  onRetry: () => void;
  onWrite: (item: Schemas["PromptResponse"]) => void;
  onDelete: (id: number) => void;
}) {
  return (
    <>
      <FilterBar value={props.filters} onChange={props.onFilterChange} onClear={props.onClearFilters} />
      <AsyncBoundary label="Loading essay prompts..." rows={4} onRetry={() => props.onRetry()}>
        <Show
          when={props.prompts().items.length > 0}
          fallback={<EmptyState title="No prompts found" message="Adjust your filters or check back later." />}
        >
          <div class="grid gap-4 md:grid-cols-2">
            <For each={props.prompts().items}>
              {(p) => <EssayPromptCard prompt={p} isAdmin={props.isAdmin} onWrite={props.onWrite} onDelete={props.onDelete} />}
            </For>
          </div>
          <Pagination page={props.prompts().page} pages={props.prompts().pages} total={props.prompts().total} onPageChange={props.onPageChange} />
        </Show>
      </AsyncBoundary>
    </>
  );
}
