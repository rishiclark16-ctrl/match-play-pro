const OPEN = '[role="dialog"], [role="alertdialog"], [role="menu"], [data-overlay] > *';

/** Whether any sheet, dialog, menu or tour is on screen. */
export function popupOpen(): boolean {
  return document.querySelector(OPEN) !== null;
}

/**
 * Opens something nobody asked for (a tour, a prompt) after `delay`, and only once
 * nothing else is open, so it never lands on top of what someone is doing.
 * Returns a cancel function.
 */
export function whenNoPopup(cb: () => void, delay: number): () => void {
  let timer: ReturnType<typeof setTimeout>;
  const attempt = () => { if (popupOpen()) timer = setTimeout(attempt, delay); else cb(); };
  timer = setTimeout(attempt, delay);
  return () => clearTimeout(timer);
}
