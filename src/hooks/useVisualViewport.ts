import { useEffect, useState } from 'react';

export interface VisibleArea {
  /** Height of the part of the screen the keyboard doesn't cover. */
  height: number;
  /** How far iOS has panned the page to show the focused field. */
  offsetTop: number;
  /** True while an on-screen keyboard covers part of the screen. */
  keyboardOpen: boolean;
}

/** Smaller than any phone keyboard, larger than iOS's toolbar wobble. */
const KEYBOARD_THRESHOLD = 120;

export function readVisibleArea(
  vv: Pick<VisualViewport, 'height' | 'offsetTop'> | null | undefined,
  innerHeight: number,
): VisibleArea | null {
  if (!vv) return null;
  return {
    height: vv.height,
    offsetTop: vv.offsetTop,
    keyboardOpen: innerHeight - vv.height > KEYBOARD_THRESHOLD,
  };
}

/**
 * The visible part of the screen. In the iOS app the keyboard slides over the
 * web view instead of shrinking it, so a full-screen layout keeps its bottom
 * buttons under the keyboard. A screen that sizes itself to this area keeps
 * its Next/Save button just above the keyboard.
 */
export function useVisualViewport(): VisibleArea | null {
  const [area, setArea] = useState<VisibleArea | null>(() =>
    typeof window === 'undefined' ? null : readVisibleArea(window.visualViewport, window.innerHeight),
  );

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setArea(readVisibleArea(vv, window.innerHeight)));
    };
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    update();
    return () => {
      cancelAnimationFrame(frame);
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);

  return area;
}
