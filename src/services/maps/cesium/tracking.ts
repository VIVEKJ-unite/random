/**
 * Cesium Tracking Service
 *
 * Hardening:
 *   - TRACKING_NONE is frozen (immutable shared sentinel)
 *   - duplicate trackedEntity assignment removed
 *   - stopTracking guards against already-undefined trackedEntity
 *   - applyPulse/removePulse guard against missing billboard
 */

declare const Cesium: any;

export type TrackingMode = 'none' | 'entity';

export interface CameraTarget {
  entityId: string;
  label: string;
}

export interface MapTrackingState {
  mode: TrackingMode;
  target: CameraTarget | null;
}

export const TRACKING_NONE: Readonly<MapTrackingState> = Object.freeze({
  mode: 'none' as const,
  target: null,
});

// ─── Pulse animation ──────────────────────────────────────────────────────────

function applyPulse(entity: any): void {
  if (!entity?.billboard) return;
  const start = Date.now();
  entity.billboard.scale = new Cesium.CallbackProperty(() => {
    const t = (Date.now() - start) / 1000;
    return 1.0 + 0.25 * (1 + Math.sin(t * 3));
  }, false);
}

function removePulse(entity: any): void {
  if (!entity?.billboard) return;
  try {
    entity.billboard.scale = 1.0;
  } catch { /* entity may have been removed */ }
}

// ─── Public API ───────────────────────────────────────────────────────────────

export function startTracking(
  viewer: any,
  entityId: string,
  label: string,
): MapTrackingState {
  if (!viewer || viewer.isDestroyed()) return { ...TRACKING_NONE };

  const entity = viewer.entities.getById(entityId);
  if (!entity) return { ...TRACKING_NONE };

  // Stop any previous tracking first
  stopTracking(viewer);

  applyPulse(entity);
  viewer.trackedEntity = entity;

  return { mode: 'entity', target: { entityId, label } };
}

export function stopTracking(viewer: any): void {
  if (!viewer || viewer.isDestroyed()) return;

  const prev = viewer.trackedEntity;
  if (prev) removePulse(prev);

  // Only assign if currently set — avoids unnecessary Cesium state change
  if (viewer.trackedEntity !== undefined) {
    viewer.trackedEntity = undefined;
  }
}
