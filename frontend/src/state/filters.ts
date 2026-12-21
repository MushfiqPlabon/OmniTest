import { useSearchParams } from "@solidjs/router";
import { createMemo } from "solid-js";
import type { FilterState } from "@/components/FilterBar";

export function parsePositiveIntParam(rawVal: string | string[] | undefined): number | null {
  const num = typeof rawVal === "string" ? Number(rawVal) : 0;
  return Number.isInteger(num) && num > 0 ? num : null;
}

export function usePagedFilters() {
  const [searchParams, setSearchParams] = useSearchParams();

  const filters = createMemo<FilterState>(() => ({
    search: typeof searchParams.search === "string" ? searchParams.search : "",
    subject: typeof searchParams.subject === "string" ? searchParams.subject : "",
    difficulty: typeof searchParams.difficulty === "string" ? searchParams.difficulty : "",
  }));

  const page = createMemo<number>(() => parsePositiveIntParam(searchParams.page) ?? 1);

  const updateFilters = (next: Partial<FilterState>) => {
    const patch: Record<string, string | undefined> = { page: undefined };
    if ("search" in next) patch.search = next.search || undefined;
    if ("subject" in next) patch.subject = next.subject || undefined;
    if ("difficulty" in next) patch.difficulty = next.difficulty || undefined;
    setSearchParams(patch);
  };

  const clearFilters = () => {
    setSearchParams({ search: undefined, subject: undefined, difficulty: undefined, page: undefined });
  };

  const setPage = (nextPage: number) => {
    setSearchParams({ page: nextPage > 1 ? String(nextPage) : undefined });
  };

  const apiQuery = (size = 10) => {
    const f = filters();
    return {
      page: page(),
      size,
      search: f.search.trim() || undefined,
      subject: f.subject || undefined,
      difficulty: f.difficulty || undefined,
    };
  };

  return { filters, updateFilters, clearFilters, setPage, apiQuery };
}
