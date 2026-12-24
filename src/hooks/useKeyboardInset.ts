import { useEffect } from 'react';
import { readVisibleArea } from './useVisualViewport';

/**
 * Publishes the on-screen keyboard as CSS variables, once for the whole app:
 * --kb         how much of the screen it covers
 * --kb-bottom  where its top edge is, measured from the bottom of the page
 * --vv-top     how far iOS has panned the page
 * All 0px while it's closed. Popups position themselves with these (index.css:
 * .overlay-sheet, .overlay-center), so their fields and buttons stay above it.
 */
export function useKeyboardInset(): void {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    let frame = 0;
    const apply = () => {
      const area = readVisibleArea(vv, window.innerHeight);
      const open = !!area?.keyboardOpen;
      const kb = open ? Math.round(window.innerHeight - vv.height) : 0;
      const top = open ? Math.round(vv.offsetTop) : 0;
      const before = root.style.getPropertyValue('--kb');
      root.style.setProperty('--kb', `${kb}px`);
      root.style.setProperty('--vv-top', `${top}px`);
      root.style.setProperty('--kb-bottom', `${Math.max(0, kb - top)}px`);
      // A popup just got shorter: keep the field being typed in on screen.
      if (open && before !== `${kb}px`) {
        const field = document.activeElement;
        if (field?.closest('[role="dialog"], [role="alertdialog"], [data-overlay]')) field.scrollIntoView({ block: 'nearest' });
      }
    };
    const update = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(apply); };
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    update();
    return () => {
      cancelAnimationFrame(frame);
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);
}
