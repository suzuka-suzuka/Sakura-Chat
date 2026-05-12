import { useEffect, useRef, useState } from "react";

const TICK_MS = 35;
const MAX_CHARS_PER_TICK = 48;
const FAST_FORWARD_BACKLOG = 800;

function getStepSize(backlog: number) {
  if (backlog > FAST_FORWARD_BACKLOG) {
    return Math.min(backlog, 180);
  }

  return Math.min(MAX_CHARS_PER_TICK, Math.max(1, Math.ceil(backlog / 8)));
}

export function useSmoothedText(targetText: string, enabled: boolean) {
  const [displayedText, setDisplayedText] = useState(targetText);
  const displayedRef = useRef(targetText);
  const frameRef = useRef<number | null>(null);
  const lastTickRef = useRef(0);
  const targetRef = useRef(targetText);

  useEffect(() => {
    return () => {
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
      }
    };
  }, []);

  useEffect(() => {
    targetRef.current = targetText;

    if (!enabled) {
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
      displayedRef.current = targetText;
      setDisplayedText(targetText);
      return;
    }

    if (!targetText.startsWith(displayedRef.current)) {
      displayedRef.current = targetText;
      setDisplayedText(targetText);
      return;
    }

    if (
      frameRef.current !== null ||
      displayedRef.current.length >= targetText.length
    ) {
      return;
    }

    const tick = (timestamp: number) => {
      if (timestamp - lastTickRef.current < TICK_MS) {
        frameRef.current = requestAnimationFrame(tick);
        return;
      }

      lastTickRef.current = timestamp;

      const current = displayedRef.current;
      const target = targetRef.current;

      if (!target.startsWith(current)) {
        displayedRef.current = target;
        setDisplayedText(target);
        frameRef.current = null;
        return;
      }

      const backlog = target.length - current.length;

      if (backlog <= 0) {
        frameRef.current = null;
        return;
      }

      const nextText = target.slice(0, current.length + getStepSize(backlog));
      displayedRef.current = nextText;
      setDisplayedText(nextText);
      frameRef.current = requestAnimationFrame(tick);
    };

    frameRef.current = requestAnimationFrame(tick);
  }, [targetText, enabled]);

  return displayedText;
}
