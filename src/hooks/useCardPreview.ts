import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type PointerEvent,
} from "react";
import type { ThumbnailFrame } from "../types/catalog";
import { frameIndexAtRatio, preloadImage } from "../lib/thumbnails";

/**
 * Timings for the card hover preview.
 *
 * - intentMs: wait before the first swap, so sweeping the pointer across the
 *   grid never makes cards flicker (preloading starts immediately anyway).
 * - dwellMs: how long each frame stays up during autoplay (all 5 frames show
 *   in about 4.5 s, about as long as people rest on a card).
 * - fadeMs / scrubFadeMs: crossfade for autoplay, and a snappier one while the
 *   pointer picks frames.
 * - resumeAfterIdleMs: autoplay resumes after the pointer rests this long.
 * - scrubThresholdPx: horizontal movement that switches autoplay to scrubbing.
 * - zoomScale / zoomMs: slow, subtle zoom while previewing.
 */
export const PREVIEW_TIMING = {
  intentMs: 250,
  dwellMs: 900,
  fadeMs: 250,
  scrubFadeMs: 90,
  resumeAfterIdleMs: 1000,
  scrubThresholdPx: 12,
  zoomScale: 1.04,
  zoomMs: 4000,
} as const;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function isKeyboardFocus(el: Element): boolean {
  try {
    return el.matches(":focus-visible");
  } catch {
    return true;
  }
}

export interface CardPreview {
  /** Index of the frame to show (0 = poster). */
  index: number;
  /** The card is hovered (mouse/pen) or keyboard-focused. */
  active: boolean;
  /** The pointer is picking frames by position. */
  scrubbing: boolean;
  /** Frames 1..n may be mounted (true after the first activation). */
  primed: boolean;
  /** Reduced motion was requested when the preview started. */
  reducedMotion: boolean;
  /** Report a frame that failed to load so it is skipped from now on. */
  markFailed: (index: number) => void;
  handlers: {
    onPointerEnter: (e: PointerEvent<HTMLElement>) => void;
    onPointerLeave: (e: PointerEvent<HTMLElement>) => void;
    onPointerMove: (e: PointerEvent<HTMLElement>) => void;
    onFocus: (e: FocusEvent<HTMLElement>) => void;
    onBlur: (e: FocusEvent<HTMLElement>) => void;
  };
}

/**
 * Hover/focus preview for a video card: autoplay through the frames after a
 * short hover intent, and let horizontal pointer movement scrub through them
 * (autoplay resumes once the pointer rests). Touch pointers are ignored, so
 * touch screens just show the poster.
 */
export function useCardPreview(frames: readonly ThumbnailFrame[] | undefined): CardPreview {
  const count = frames?.length ?? 0;
  const [index, setIndex] = useState(0);
  const [active, setActive] = useState(false);
  const [scrubbing, setScrubbing] = useState(false);
  const [primed, setPrimed] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  const hovered = useRef(false);
  const focused = useRef(false);
  const ready = useRef(new Set<number>([0]));
  const failed = useRef(new Set<number>());
  const startX = useRef<number | null>(null);
  const scrubbingRef = useRef(false);
  const reducedRef = useRef(false);
  const timers = useRef<{
    intent?: ReturnType<typeof setTimeout>;
    cycle?: ReturnType<typeof setInterval>;
    idle?: ReturnType<typeof setTimeout>;
  }>({});

  const usable = useCallback(
    (i: number) => ready.current.has(i) && !failed.current.has(i),
    [],
  );

  const stopTimers = useCallback(() => {
    const t = timers.current;
    clearTimeout(t.intent);
    clearInterval(t.cycle);
    clearTimeout(t.idle);
    timers.current = {};
  }, []);

  useEffect(() => stopTimers, [stopTimers]);

  // Next usable frame after `from`, wrapping; stays put when none is ready.
  const nextUsable = useCallback(
    (from: number) => {
      for (let step = 1; step <= count; step++) {
        const i = (from + step) % count;
        if (usable(i)) return i;
      }
      return from;
    },
    [count, usable],
  );

  const startCycle = useCallback(() => {
    clearInterval(timers.current.cycle);
    timers.current.cycle = setInterval(() => {
      setIndex((i) => nextUsable(i));
    }, PREVIEW_TIMING.dwellMs);
  }, [nextUsable]);

  const start = useCallback(() => {
    if (count < 2) return;
    const reduced = prefersReducedMotion();
    reducedRef.current = reduced;
    setReducedMotion(reduced);
    setActive(true);
    setPrimed(true);
    startX.current = null;

    frames?.forEach((frame, i) => {
      if (i === 0 || ready.current.has(i)) return;
      preloadImage(frame.url).then(
        () => ready.current.add(i),
        () => failed.current.add(i),
      );
    });

    if (reduced) return;
    timers.current.intent = setTimeout(() => {
      setIndex((i) => nextUsable(i));
      startCycle();
    }, PREVIEW_TIMING.intentMs);
  }, [count, frames, nextUsable, startCycle]);

  const stop = useCallback(() => {
    stopTimers();
    scrubbingRef.current = false;
    setActive(false);
    setScrubbing(false);
    setIndex(0);
  }, [stopTimers]);

  const engage = useCallback(
    (source: "hover" | "focus") => {
      const wasActive = hovered.current || focused.current;
      if (source === "hover") hovered.current = true;
      else focused.current = true;
      if (!wasActive) start();
    },
    [start],
  );

  const release = useCallback(
    (source: "hover" | "focus") => {
      if (source === "hover") hovered.current = false;
      else focused.current = false;
      if (!hovered.current && !focused.current) stop();
    },
    [stop],
  );

  const onPointerMove = useCallback(
    (e: PointerEvent<HTMLElement>) => {
      if (e.pointerType === "touch" || !hovered.current || count < 2) return;

      if (!scrubbingRef.current) {
        if (startX.current === null) {
          startX.current = e.clientX;
          return;
        }
        if (Math.abs(e.clientX - startX.current) < PREVIEW_TIMING.scrubThresholdPx) {
          return;
        }
        scrubbingRef.current = true;
        setScrubbing(true);
      }

      const rect = e.currentTarget.getBoundingClientRect();
      const ratio = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0;
      const target = frameIndexAtRatio(count, ratio);
      if (usable(target)) setIndex(target);

      // Pause autoplay while the pointer moves; resume once it rests.
      stopTimers();
      if (!reducedRef.current) {
        timers.current.idle = setTimeout(() => {
          scrubbingRef.current = false;
          setScrubbing(false);
          startX.current = null;
          startCycle();
        }, PREVIEW_TIMING.resumeAfterIdleMs);
      }
    },
    [count, startCycle, stopTimers, usable],
  );

  const markFailed = useCallback((i: number) => {
    failed.current.add(i);
    setIndex((cur) => (cur === i ? 0 : cur));
  }, []);

  return {
    index: Math.min(index, Math.max(0, count - 1)),
    active,
    scrubbing,
    primed,
    reducedMotion,
    markFailed,
    handlers: {
      onPointerEnter: (e) => {
        if (e.pointerType !== "touch") engage("hover");
      },
      onPointerLeave: (e) => {
        if (e.pointerType !== "touch") release("hover");
      },
      onPointerMove,
      onFocus: (e) => {
        if (isKeyboardFocus(e.currentTarget)) engage("focus");
      },
      onBlur: () => release("focus"),
    },
  };
}
