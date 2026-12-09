import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

/**
 * Back that always lands somewhere. A screen opened straight from a push
 * notification or a link has no page behind it, and navigate(-1) left a blank
 * screen. Then it goes to `fallback` (Home by default).
 */
export function useGoBack(fallback = '/') {
  const navigate = useNavigate();
  return useCallback(() => {
    const idx = (window.history.state as { idx?: number } | null)?.idx;
    if (typeof idx === 'number' && idx > 0) navigate(-1);
    else navigate(fallback, { replace: true });
  }, [navigate, fallback]);
}
