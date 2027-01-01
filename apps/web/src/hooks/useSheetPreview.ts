"use client";

import { useCallback, useState, type MouseEvent } from "react";

const SIDE_BY_SIDE = "(min-width: 1000px)";

export const hasRoomForPreview = () => window.matchMedia(SIDE_BY_SIDE).matches;

/** A list of links to papers, where a plain click shows the paper beside the list if
 * there is room. On a phone, and for new-tab clicks, they stay ordinary links. */
export function useSheetPreview() {
  const [chosen, setChosen] = useState<string | null>(null);
  const onLinkClick = useCallback((e: MouseEvent, id: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !hasRoomForPreview()) return;
    e.preventDefault();
    setChosen(id);
  }, []);
  return { chosen, setChosen, onLinkClick };
}
