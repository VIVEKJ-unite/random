/**
 * Cesium Entities Service
 *
 * Hardening:
 *   - coordinate validation before every entity creation
 *   - removeByPrefix snapshots the live array before iterating
 *   - all public functions guard viewer.isDestroyed()
 *   - SVG data URIs memoised per fill+selected key to avoid redundant encoding
 */

declare const Cesium: any;

// ─── Coordinate validation ────────────────────────────────────────────────────

function isValidCoord(lon: number, lat: number): boolean {
  return (
    Number.isFinite(lon) && Number.isFinite(lat) &&
    lon >= -180 && lon <= 180 &&
    lat >= -90  && lat <= 90
  );
}

// ─── SVG pin factory (memoised) ───────────────────────────────────────────────

const svgCache = new Map<string, string>();

function pinSvg(fill: string): string {
  const key = `pin:${fill}`;
  if (svgCache.has(key)) return svgCache.get(key)!;
  const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="40" viewBox="0 0 32 40">
      <path d="M16 0C7.163 0 0 7.163 0 16c0 10 16 24 16 24s16-14 16-24C32 7.163 24.837 0 16 0z"
            fill="${fill}" stroke="white" stroke-width="2"/>
      <circle cx="16" cy="16" r="6" fill="white"/>
    </svg>`
  )}`;
  svgCache.set(key, uri);
  return uri;
}

function eventPinSvg(fill: string, selected: boolean): string {
  const key = `event:${fill}:${selected}`;
  if (svgCache.has(key)) return svgCache.get(key)!;
  const stroke = selected ? '#facc15' : 'white';
  const sw     = selected ? 3 : 2;
  const w      = selected ? 38 : 28;
  const h      = selected ? 48 : 36;
  const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 32 40">
      <path d="M16 0C7.163 0 0 7.163 0 16c0 10 16 24 16 24s16-14 16-24C32 7.163 24.837 0 16 0z"
            fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>
      <circle cx="16" cy="16" r="6" fill="white"/>
    </svg>`
  )}`;
  svgCache.set(key, uri);
  return uri;
}

// ─── Safe remove helpers ──────────────────────────────────────────────────────

function removeById(viewer: any, id: string): void {
  if (!viewer || viewer.isDestroyed()) return;
  const e = viewer.entities.getById(id);
  if (e) viewer.entities.remove(e);
}

function removeByPrefix(viewer: any, prefix: string): void {
  if (!viewer || viewer.isDestroyed()) return;
  // Snapshot before iterating — never mutate a live collection
  const toRemove: any[] = Array.from(viewer.entities.values).filter(
    (e: any) => typeof e.id === 'string' && e.id.startsWith(prefix)
  );
  toRemove.forEach(e => viewer.entities.remove(e));
}

// ─── Origin / Destination pins ────────────────────────────────────────────────

export interface PinOptions {
  id: string;
  longitude: number;
  latitude: number;
  label: string;
  color: string;
}

export function upsertPin(viewer: any, opts: PinOptions): void {
  if (!viewer || viewer.isDestroyed()) return;
  if (!isValidCoord(opts.longitude, opts.latitude)) return;
  removeById(viewer, opts.id);

  viewer.entities.add({
    id: opts.id,
    position: Cesium.Cartesian3.fromDegrees(opts.longitude, opts.latitude, 0),
    billboard: {
      image: pinSvg(opts.color),
      verticalOrigin:  Cesium.VerticalOrigin.BOTTOM,
      horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
      width:  32,
      height: 40,
      heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    },
    label: {
      text: opts.label,
      font: '600 13px Inter, system-ui, sans-serif',
      style: Cesium.LabelStyle.FILL_AND_OUTLINE,
      fillColor: Cesium.Color.WHITE,
      outlineColor: Cesium.Color.fromCssColorString('#0f172a'),
      outlineWidth: 3,
      verticalOrigin:  Cesium.VerticalOrigin.BOTTOM,
      horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
      pixelOffset: new Cesium.Cartesian2(0, -44),
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
      showBackground: true,
      backgroundColor: Cesium.Color.fromCssColorString(opts.color).withAlpha(0.9),
      backgroundPadding: new Cesium.Cartesian2(8, 4),
    },
  });
}

export function clearPins(viewer: any): void {
  removeByPrefix(viewer, 'pin-');
}

// ─── Route polyline ───────────────────────────────────────────────────────────

export interface RouteEntityOptions {
  geometry: GeoJSON.LineString;
  color?: string;
  width?: number;
}

export function upsertRoute(viewer: any, opts: RouteEntityOptions): void {
  if (!viewer || viewer.isDestroyed()) return;

  // Validate geometry
  if (!opts.geometry?.coordinates || opts.geometry.coordinates.length < 2) return;

  const positions = opts.geometry.coordinates
    .filter((c: number[]) => isValidCoord(c[0], c[1]))
    .map((c: number[]) => Cesium.Cartesian3.fromDegrees(c[0], c[1], (c[2] ?? 0) + 5));

  if (positions.length < 2) return;

  removeById(viewer, 'route-line');

  const color = opts.color ?? '#3b82f6';

  viewer.entities.add({
    id: 'route-line',
    polyline: {
      positions,
      width: opts.width ?? 6,
      material: new Cesium.PolylineOutlineMaterialProperty({
        color: Cesium.Color.fromCssColorString(color),
        outlineWidth: 2,
        outlineColor: Cesium.Color.fromCssColorString('#1e3a5f').withAlpha(0.9),
      }),
      clampToGround: true,
    },
  });
}

export function removeRouteEntity(viewer: any): void {
  removeById(viewer, 'route-line');
}

// ─── Event markers ────────────────────────────────────────────────────────────

export interface EventMarkerOptions {
  id: string;
  longitude: number;
  latitude: number;
  title: string;
  startTime: string;
  priority: 'high' | 'medium' | 'low';
  selected?: boolean;
}

const PRIORITY_COLOR: Record<string, string> = {
  high:   '#ef4444',
  medium: '#f59e0b',
  low:    '#22c55e',
};

export function upsertEventMarker(viewer: any, opts: EventMarkerOptions): void {
  if (!viewer || viewer.isDestroyed()) return;
  if (!isValidCoord(opts.longitude, opts.latitude)) return;

  const entityId = `event-${opts.id}`;
  removeById(viewer, entityId);

  const color    = PRIORITY_COLOR[opts.priority] ?? '#6366f1';
  const selected = opts.selected ?? false;

  // Safe date parse — fall back to empty string
  let timeStr = '';
  try {
    timeStr = new Date(opts.startTime).toLocaleTimeString('en-US', {
      hour: 'numeric', minute: '2-digit',
    });
  } catch { /* invalid date — leave empty */ }

  viewer.entities.add({
    id: entityId,
    properties: { eventId: opts.id },
    position: Cesium.Cartesian3.fromDegrees(opts.longitude, opts.latitude, 0),
    billboard: {
      image: eventPinSvg(color, selected),
      verticalOrigin:  Cesium.VerticalOrigin.BOTTOM,
      horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
      width:  selected ? 38 : 28,
      height: selected ? 48 : 36,
      heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    },
    label: {
      text: timeStr ? `${opts.title}\n${timeStr}` : opts.title,
      font: selected
        ? '700 13px Inter, system-ui, sans-serif'
        : '500 12px Inter, system-ui, sans-serif',
      style: Cesium.LabelStyle.FILL_AND_OUTLINE,
      fillColor: Cesium.Color.WHITE,
      outlineColor: Cesium.Color.fromCssColorString('#0f172a'),
      outlineWidth: selected ? 4 : 2,
      verticalOrigin:  Cesium.VerticalOrigin.BOTTOM,
      horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
      pixelOffset: new Cesium.Cartesian2(0, selected ? -52 : -40),
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
      showBackground: true,
      backgroundColor: Cesium.Color.fromCssColorString(color).withAlpha(selected ? 0.95 : 0.8),
      backgroundPadding: new Cesium.Cartesian2(8, 4),
      show: selected,
    },
  });
}

export function clearEventMarkers(viewer: any): void {
  removeByPrefix(viewer, 'event-');
}

// ─── Click handler ────────────────────────────────────────────────────────────

export function registerClickHandler(
  viewer: any,
  onEventClick: (eventId: string) => void,
): () => void {
  if (!viewer || viewer.isDestroyed()) return () => {};

  const handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);

  handler.setInputAction((click: any) => {
    try {
      const picked = viewer.scene.pick(click.position);
      if (!Cesium.defined(picked) || !picked.id) return;

      const entityId: string =
        typeof picked.id?.id === 'string' ? picked.id.id : '';

      if (entityId.startsWith('event-')) {
        onEventClick(entityId.replace(/^event-/, ''));
      }
    } catch { /* pick can throw if scene is mid-render */ }
  }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

  return () => {
    try {
      if (!handler.isDestroyed()) handler.destroy();
    } catch { /* already destroyed */ }
  };
}
