/**
 * Cesium Camera Service — uses window.Cesium directly.
 */

declare const Cesium: any;

export interface FlyToPointOptions {
  longitude: number;
  latitude: number;
  height?: number;
  duration?: number;
}

export interface FlyToBoundsOptions {
  coordinates: [number, number][];
  padding?: number;
  duration?: number;
}

export function flyToPoint(viewer: any, opts: FlyToPointOptions): void {
  if (viewer.isDestroyed()) return;
  const { longitude, latitude, height = 15_000, duration = 2 } = opts;
  viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(longitude, latitude, height),
    orientation: {
      heading: Cesium.Math.toRadians(0),
      pitch: Cesium.Math.toRadians(-45),
      roll: 0,
    },
    duration,
  });
}

export function flyToBounds(viewer: any, opts: FlyToBoundsOptions): void {
  if (viewer.isDestroyed() || opts.coordinates.length === 0) return;
  const { coordinates, padding = 0.3, duration = 2.5 } = opts;

  const cartesians = coordinates.map(([lon, lat]) =>
    Cesium.Cartesian3.fromDegrees(lon, lat, 0)
  );

  const sphere = Cesium.BoundingSphere.fromPoints(cartesians);
  sphere.radius *= 1 + padding;

  viewer.camera.flyToBoundingSphere(sphere, {
    duration,
    offset: new Cesium.HeadingPitchRange(
      Cesium.Math.toRadians(0),
      Cesium.Math.toRadians(-50),
      sphere.radius * 2.5,
    ),
  });
}

export function flyToWorld(viewer: any): void {
  if (viewer.isDestroyed()) return;
  viewer.camera.flyHome(1.5);
}

/**
 * Fly to a single event with a close angled view.
 * height ~4 km, pitch -35° gives a nice spatial perspective.
 */
export function flyToEvent(
  viewer: any,
  longitude: number,
  latitude: number,
  duration = 1.8,
): void {
  if (viewer.isDestroyed()) return;
  viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(longitude, latitude, 4_500),
    orientation: {
      heading: Cesium.Math.toRadians(20),
      pitch: Cesium.Math.toRadians(-35),
      roll: 0,
    },
    duration,
    easingFunction: Cesium.EasingFunction.CUBIC_IN_OUT,
  });
}

/**
 * Fit the camera to every entity currently in the viewer.
 * Falls back to flyHome if there are no entities.
 */
export function flyToOverview(viewer: any, duration = 2.5): void {
  if (viewer.isDestroyed()) return;

  const entities: any[] = viewer.entities.values;
  if (entities.length === 0) {
    viewer.camera.flyHome(duration);
    return;
  }

  // Collect all positions from billboards and polylines
  const positions: any[] = [];
  entities.forEach((e: any) => {
    if (e.position) {
      const pos = e.position.getValue(Cesium.JulianDate.now());
      if (pos) positions.push(pos);
    }
    if (e.polyline?.positions) {
      const pts = e.polyline.positions.getValue(Cesium.JulianDate.now());
      if (Array.isArray(pts)) positions.push(...pts);
    }
  });

  if (positions.length === 0) {
    viewer.camera.flyHome(duration);
    return;
  }

  const sphere = Cesium.BoundingSphere.fromPoints(positions);
  // Add generous padding so nothing is clipped at the edges
  sphere.radius = Math.max(sphere.radius * 1.4, 5_000);

  viewer.camera.flyToBoundingSphere(sphere, {
    duration,
    offset: new Cesium.HeadingPitchRange(
      Cesium.Math.toRadians(0),
      Cesium.Math.toRadians(-55),
      sphere.radius * 2.2,
    ),
  });
}

/**
 * Smoothly reset the camera to the default world view.
 */
export function resetCamera(viewer: any): void {
  if (viewer.isDestroyed()) return;
  viewer.camera.flyHome(1.8);
}
