"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  BOOKMARKS_CHANGED,
  readLocalBookmarks,
  toggleLocalBookmark,
  useBookmarks,
  useCreateBookmark,
  useDeleteBookmark,
  type BookmarksResponse,
} from "@/hooks/useBookmarks";

function subscribe(onChange: () => void) {
  window.addEventListener(BOOKMARKS_CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(BOOKMARKS_CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Saved papers, from this browser first and the server once it has answered. */
export function useSavedPapers() {
  const queryClient = useQueryClient();
  const { data } = useBookmarks();
  const { mutate: create } = useCreateBookmark();
  const { mutate: remove } = useDeleteBookmark();
  const localKey = useSyncExternalStore(
    subscribe,
    () => readLocalBookmarks().join(),
    () => "",
  );

  const saved = useMemo(
    () =>
      new Set([
        ...localKey.split(",").filter(Boolean),
        ...(data?.data ?? []).map((b) => b.entity_id),
      ]),
    [localKey, data],
  );

  const setSaved = useCallback(
    (id: string, on: boolean, entityType = "paper") => {
      toggleLocalBookmark(id, on);
      if (on) {
        create(
          { entity_type: entityType, entity_id: id },
          {
            // Undone while the request was still on its way: take it off the server too.
            onSuccess: (bookmark) => {
              if (!readLocalBookmarks().includes(id)) remove({ id: bookmark.id, entityId: id });
            },
          },
        );
        return;
      }
      const server = queryClient
        .getQueryData<BookmarksResponse>(["bookmarks"])
        ?.data.find((b) => b.entity_id === id);
      if (!server) return;
      queryClient.setQueryData<BookmarksResponse>(["bookmarks"], (old) =>
        old ? { ...old, data: old.data.filter((b) => b.entity_id !== id) } : old,
      );
      remove({ id: server.id, entityId: id });
    },
    [create, remove, queryClient],
  );

  return { isSaved: useCallback((id: string) => saved.has(id), [saved]), setSaved };
}
