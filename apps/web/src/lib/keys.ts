/** True when a key press belongs to a field or a shortcut, so the page should leave it alone. */
export function isTyping(e: KeyboardEvent): boolean {
  if (e.metaKey || e.ctrlKey || e.altKey) return true;
  const target = e.target as HTMLElement | null;
  return !!target?.closest?.("input, select, textarea, [contenteditable], [role=dialog]");
}
