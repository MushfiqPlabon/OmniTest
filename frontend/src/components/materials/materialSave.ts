import { createSignal } from "solid-js";
import { api, type Schemas, unwrap } from "@/api/client";
import type { Difficulty } from "@/lib/uiConstants";
import { useToast } from "@/state/toast";
import { useAsyncAction } from "@/state/useAsyncAction";

export async function saveMaterialSubmission(opts: {
  editingId: number | null;
  mode: "text" | "file";
  title: string;
  subject: string;
  topic: string;
  difficulty: Difficulty;
  source: string;
  content: string;
  file: File | null;
}): Promise<string> {
  const payload: Schemas["MaterialCreate"] = {
    title: opts.title.trim(),
    subject: opts.subject.trim(),
    topic: opts.topic.trim(),
    difficulty: opts.difficulty,
    source: opts.source.trim() || null,
    content: opts.content,
  };
  if (opts.editingId !== null) {
    await unwrap(
      api.PATCH("/api/v1/materials/{material_id}", {
        params: { path: { material_id: opts.editingId } },
        body: payload,
      }),
    );
    return "Study material updated";
  }
  if (opts.mode === "file") {
    if (!opts.file) throw new Error("Choose a .md or .txt file to upload");
    const fd = new FormData();
    fd.append("title", payload.title);
    fd.append("subject", payload.subject);
    fd.append("topic", payload.topic);
    fd.append("difficulty", payload.difficulty);
    fd.append("file", opts.file);
    await unwrap(api.POST("/api/v1/materials/upload", { body: fd as never, bodySerializer: () => fd }));
    return "Material uploaded & ingested";
  }
  await unwrap(api.POST("/api/v1/materials", { body: payload }));
  return "Study material created";
}

export async function deleteMaterialById(id: number) {
  await unwrap(api.DELETE("/api/v1/materials/{material_id}", { params: { path: { material_id: id } } }));
}

export function useMaterialReingest() {
  const toast = useToast();
  const [ingestingId, setIngestingId] = createSignal<number | null>(null);
  const { run } = useAsyncAction("Re-ingest failed");

  const reingest = async (id: number) => {
    setIngestingId(id);
    try {
      await run(async () => {
        const res = await unwrap(api.POST("/api/v1/materials/{material_id}/ingest", { params: { path: { material_id: id } } }));
        toast.push(`Re-ingested (${res.chunks_created} chunks indexed)`, "success");
      });
    } finally {
      setIngestingId(null);
    }
  };

  return { ingestingId, reingest };
}
