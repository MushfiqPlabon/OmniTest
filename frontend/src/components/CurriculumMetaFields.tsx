import { For } from "solid-js";
import { type Difficulty, INPUT_CLS, SUBJECT_SUGGESTIONS } from "@/lib/format";

export function CurriculumMetaFields(props: {
  listId: string;
  subject: string;
  topic: string;
  difficulty: Difficulty;
  onSubject: (v: string) => void;
  onTopic: (v: string) => void;
  onDifficulty: (v: Difficulty) => void;
}) {
  return (
    <div class="grid gap-3 sm:grid-cols-3">
      <label class="space-y-1 text-xs font-medium text-ink">
        <span>Subject</span>
        <input
          list={props.listId}
          class={INPUT_CLS}
          required
          minlength={2}
          maxlength={100}
          value={props.subject}
          onInput={(e) => props.onSubject(e.currentTarget.value)}
        />
        <datalist id={props.listId}>
          <For each={SUBJECT_SUGGESTIONS}>{(s) => <option value={s} />}</For>
        </datalist>
      </label>
      <label class="space-y-1 text-xs font-medium text-ink">
        <span>Topic</span>
        <input
          class={INPUT_CLS}
          required
          minlength={2}
          maxlength={100}
          value={props.topic}
          onInput={(e) => props.onTopic(e.currentTarget.value)}
        />
      </label>
      <label class="space-y-1 text-xs font-medium text-ink">
        <span>Difficulty</span>
        <select
          class={INPUT_CLS}
          value={props.difficulty}
          onChange={(e) => props.onDifficulty(e.currentTarget.value as Difficulty)}
        >
          <option value="easy">Easy</option>
          <option value="medium">Medium</option>
          <option value="hard">Hard</option>
        </select>
      </label>
    </div>
  );
}
