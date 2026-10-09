import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

const easeOutQuart = (t: number) => 1 - (1 - t) ** 4;

/**
 * Animates a number from what is on screen (the final value on first paint, so SSR and hydration never flash 0) to `target` over `ms` (--dur-count).
 * Reduced motion and null return the target untouched.
 */
export function useCountUp(target: number | null, ms = 600) {
  const reduced = useReducedMotion();
  const [value, setValue] = useState(target);
  const shown = useRef(target ?? 0);

  useEffect(() => {
    if (target === null || reduced) return;
    const from = shown.current;
    const t0 = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / ms);
      shown.current = p === 1 ? target : from + (target - from) * easeOutQuart(p);
      setValue(shown.current);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, reduced, ms]);

  return target === null || reduced ? target : value;
}
