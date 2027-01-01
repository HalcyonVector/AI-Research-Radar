"use client";

import { ErrorState } from "@/components/layout/ErrorState";
import { Button } from "@/components/ui/Button";
import { usePapers } from "@/hooks/usePapers";
import { useSelectionInUrl } from "@/hooks/useSelectionInUrl";
import { useFilterStore } from "@/stores/filters";
import { PaperList } from "./PaperList";
import { PileReader } from "./PileReader";
import { SearchBand } from "./SearchBand";

const PAGE_SIZE = 24;

export function PapersExplorer() {
  const { ready, query, mode, setMode } = useSelectionInUrl();
  const { categories, dateFrom, dateTo, sort, hasSummary, reset } = useFilterStore();

  const filters = {
    q: query || undefined,
    category: categories.join(",") || undefined,
    date_from: dateFrom || undefined,
    date_to: dateTo || undefined,
    sort,
    has_summary: hasSummary,
    limit: PAGE_SIZE,
  };
  const results = usePapers(filters, ready);
  const papers = results.data?.pages.flatMap((page) => page.data) ?? [];
  const total = results.data?.pages[0]?.pagination?.total_count;

  return (
    <>
      <SearchBand total={results.isError ? undefined : total} mode={mode} onMode={setMode} />
      <div className="min-h-[60vh] bg-[var(--bg-base)]">
        <div className="mx-auto max-w-[calc(var(--page)+2*var(--gutter))] px-[var(--gutter)] pb-20 pt-4">
          {results.isError ? (
            <ErrorState
              title="The papers could not be loaded"
              message="The server may still be waking up, which can take a minute. Try again shortly."
              onRetry={() => results.refetch()}
            />
          ) : results.isPending ? (
            <p role="status" className="py-16 text-center text-lg text-[var(--text-secondary)]">
              Fetching papers.
            </p>
          ) : papers.length === 0 ? (
            <div className="py-16 text-center">
              <h2 className="text-3xl font-bold tracking-tight">Nothing in this pile</h2>
              <p className="mt-2 text-[var(--text-secondary)]">
                No paper matches every filter. Take one off, or start again.
              </p>
              <Button className="mt-5" onClick={reset}>
                Clear the filters
              </Button>
            </div>
          ) : mode === "pile" ? (
            <PileReader
              // a new selection is a new pile, read from the top
              key={JSON.stringify(filters)}
              papers={papers}
              total={total ?? papers.length}
              hasMore={!!results.hasNextPage}
              loadingMore={results.isFetchingNextPage}
              loadFailed={results.isFetchNextPageError}
              onMore={() => results.fetchNextPage()}
              onLeave={() => setMode("list")}
            />
          ) : (
            <PaperList
              papers={papers}
              updating={results.isPlaceholderData}
              hasMore={!!results.hasNextPage}
              loadingMore={results.isFetchingNextPage}
              onMore={() => results.fetchNextPage()}
            />
          )}
        </div>
      </div>
    </>
  );
}
