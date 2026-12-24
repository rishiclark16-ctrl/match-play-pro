import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const Depth = createContext(0);

/**
 * Renders a hand-built popup (sheet, modal, tour) directly under <body>.
 *
 * Without it a popup lives inside the page, where three things cut it off no
 * matter how high its z-index is: AppLayout's scroll area is its own stacking
 * layer (the bottom nav paints over it), iOS clips `fixed` children of a
 * scrolling container, and any transformed parent (a sliding page, translateZ)
 * becomes the box `fixed` is measured against.
 *
 * Every `fixed` popup that isn't a Radix Sheet/Dialog must be wrapped in this.
 * One opened from inside another stacks above it.
 */
export function OverlayPortal({ children }: { children: ReactNode }) {
  const depth = useContext(Depth);
  return createPortal(
    <Depth.Provider value={depth + 1}>
      <div data-overlay="" className="relative" style={{ zIndex: 50 + depth }}>{children}</div>
    </Depth.Provider>,
    document.body,
  );
}
