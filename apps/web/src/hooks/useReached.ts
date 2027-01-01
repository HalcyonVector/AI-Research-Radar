"use client";

import { useEffect, useRef, useState } from "react";

/** True once the element has come near the screen. Used to put off requests nobody may need. */
export function useReached<T extends Element>() {
  const ref = useRef<T>(null);
  const [reached, setReached] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || reached) return;
    const observer = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && setReached(true),
      { rootMargin: "300px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [reached]);
  return { ref, reached };
}
