/**
 * useCesiumViewer — manages Cesium Viewer lifecycle.
 *
 * Hardening:
 *   - initStartedRef is NOT reset on cleanup so Strict Mode double-invoke
 *     never creates two viewers
 *   - aborted flag prevents setState after unmount
 *   - ResizeObserver disconnected before viewer destroy to avoid resize
 *     callbacks on a dead viewer
 */

import { useEffect, useRef, useState } from 'react';
import { createViewer, destroyViewer, resizeViewer } from '../services/maps/cesium/viewer';

export interface UseCesiumViewerReturn {
  containerRef: React.RefObject<HTMLDivElement | null>;
  viewer: any | null;
  isLoading: boolean;
  error: string | null;
}

export function useCesiumViewer(): UseCesiumViewerReturn {
  const containerRef    = useRef<HTMLDivElement | null>(null);
  const viewerRef       = useRef<any>(null);
  const initStartedRef  = useRef(false);
  const roRef           = useRef<ResizeObserver | null>(null);

  const [viewer, setViewer]     = useState<any>(null);
  const [isLoading, setLoading] = useState(true);
  const [error, setError]       = useState<string | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Guard: only ever initialise once per mount (survives Strict Mode double-invoke)
    if (initStartedRef.current) return;
    initStartedRef.current = true;

    let aborted = false;

    (async () => {
      try {
        setLoading(true);
        setError(null);

        const v = await createViewer({ container });

        if (aborted || !container.isConnected) {
          destroyViewer(v);
          return;
        }

        viewerRef.current = v;
        setViewer(v);

        // Attach ResizeObserver after viewer is ready
        const ro = new ResizeObserver(() => {
          if (viewerRef.current) resizeViewer(viewerRef.current);
        });
        ro.observe(container);
        roRef.current = ro;
      } catch (err) {
        if (aborted) return;
        const msg = err instanceof Error ? err.message : 'Failed to initialise Cesium viewer';
        // Only log in dev — avoid leaking internals in production
        if (import.meta.env.DEV) console.error('[useCesiumViewer]', msg);
        setError(msg);
      } finally {
        if (!aborted) setLoading(false);
      }
    })();

    return () => {
      aborted = true;
      roRef.current?.disconnect();
      roRef.current = null;
      destroyViewer(viewerRef.current);
      viewerRef.current = null;
      // Do NOT reset initStartedRef — prevents Strict Mode second effect from
      // creating a second viewer after the first cleanup
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return { containerRef, viewer, isLoading, error };
}
