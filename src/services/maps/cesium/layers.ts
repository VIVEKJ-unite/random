/**
 * Cesium Layer Visibility Service
 *
 * Hardening:
 *   - snapshots entities array before iteration (avoids live-array mutation issues)
 *   - validates lat/lon before creating user location pin
 *   - all Cesium calls wrapped in isDestroyed() guards
 */

declare const Cesium: any;

export type LayerId = 'schedule' | 'routes' | 'places' | 'conflicts' | 'userLocation';

const LAYER_PREFIXES: Record<LayerId, string[]> = {
  schedule:     ['event-'],
  routes:       ['route-', 'pin-'],
  places:       ['place-'],
  conflicts:    ['conflict-'],
  userLocation: ['user-location'],
};

export function setLayerVisible(viewer: any, layer: LayerId, visible: boolean): void {
  if (!viewer || viewer.isDestroyed()) return;
  const prefixes = LAYER_PREFIXES[layer];
  // Snapshot to avoid iterating a live collection
  const snapshot: any[] = Array.from(viewer.entities.values);
  for (const entity of snapshot) {
    const id: string = typeof entity.id === 'string' ? entity.id : '';
    if (prefixes.some(p => id.startsWith(p))) {
      entity.show = visible;
    }
  }
}

// ─── Coordinate validation ────────────────────────────────────────────────────

function isValidCoord(lat: number, lon: number): boolean {
  return (
    Number.isFinite(lat) && Number.isFinite(lon) &&
    lat >= -90 && lat <= 90 &&
    lon >= -180 && lon <= 180
  );
}

// ─── User location pin ────────────────────────────────────────────────────────

export function upsertUserLocationPin(
  viewer: any,
  latitude: number,
  longitude: number,
): void {
  if (!viewer || viewer.isDestroyed()) return;
  if (!isValidCoord(latitude, longitude)) return;

  const id = 'user-location';
  const existing = viewer.entities.getById(id);
  if (existing) viewer.entities.remove(existing);

  const start = Date.now();

  viewer.entities.add({
    id,
    position: Cesium.Cartesian3.fromDegrees(longitude, latitude, 0),
    billboard: {
      image: userLocationSvg(),
      verticalOrigin:  Cesium.VerticalOrigin.CENTER,
      horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
      width:  24,
      height: 24,
      heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
      scale: new Cesium.CallbackProperty(() => {
        const t = (Date.now() - start) / 1000;
        return 1 + 0.15 * Math.abs(Math.sin(t * 1.5));
      }, false),
    },
    label: {
      text: 'You',
      font: '600 11px Inter, system-ui, sans-serif',
      style: Cesium.LabelStyle.FILL_AND_OUTLINE,
      fillColor: Cesium.Color.WHITE,
      outlineColor: Cesium.Color.fromCssColorString('#0f172a'),
      outlineWidth: 3,
      verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
      pixelOffset: new Cesium.Cartesian2(0, -16),
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
      showBackground: true,
      backgroundColor: Cesium.Color.fromCssColorString('#3b82f6').withAlpha(0.9),
      backgroundPadding: new Cesium.Cartesian2(6, 3),
    },
  });
}

function userLocationSvg(): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="10" fill="#3b82f6" fill-opacity="0.25" stroke="#3b82f6" stroke-width="1.5"/>
      <circle cx="12" cy="12" r="5" fill="#3b82f6" stroke="white" stroke-width="2"/>
    </svg>`
  )}`;
}
