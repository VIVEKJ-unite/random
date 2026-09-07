/**
 * OpenRouteService integration for geocoding and travel routing.
 *
 * Hardening:
 *   - API key never logged
 *   - returns null (not throws) on all recoverable failures
 *   - validates coordinates before sending to ORS
 *   - missing API key returns null immediately with a dev-only warning
 *   - HTTP error bodies not forwarded to console in production
 */

const API_KEY = import.meta.env.VITE_ORS_API_KEY as string | undefined;

export interface GeocodedLocation {
  latitude: number;
  longitude: number;
  formattedAddress: string;
}

export interface RouteResult {
  duration: number;           // minutes
  distance: number;           // km
  geometry: GeoJSON.LineString;
  arrivalTime: string;
  status: 'optimal' | 'delayed';
  trafficLevel: 'low' | 'medium' | 'high';
  congestionSegments: string[];
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function isValidCoord(lat: number, lon: number): boolean {
  return (
    Number.isFinite(lat) && Number.isFinite(lon) &&
    lat >= -90 && lat <= 90 &&
    lon >= -180 && lon <= 180
  );
}

function devWarn(msg: string): void {
  if (import.meta.env.DEV) console.warn('[ors.service]', msg);
}

// ─── Geocoding ────────────────────────────────────────────────────────────────

export async function geocodeAddress(address: string): Promise<GeocodedLocation | null> {
  if (!address?.trim()) return null;

  if (!API_KEY) {
    devWarn('VITE_ORS_API_KEY is not set — geocoding unavailable.');
    return null;
  }

  try {
    const url = new URL('https://api.openrouteservice.org/geocode/search');
    url.searchParams.set('api_key', API_KEY);
    url.searchParams.set('text', address.trim());
    url.searchParams.set('size', '1');

    const res = await fetch(url.toString(), {
      headers: { Accept: 'application/json' },
    });

    if (!res.ok) {
      devWarn(`Geocode request failed (${res.status})`);
      return null;
    }

    const data = await res.json();
    const feature = data?.features?.[0];
    if (!feature) return null;

    const [lon, lat] = feature.geometry.coordinates as [number, number];
    if (!isValidCoord(lat, lon)) return null;

    return {
      latitude: lat,
      longitude: lon,
      formattedAddress: feature.properties?.label ?? address,
    };
  } catch {
    devWarn('Geocode network error');
    return null;
  }
}

// ─── Route calculation ────────────────────────────────────────────────────────

const ORS_PROFILE: Record<string, string> = {
  driving: 'driving-car',
  walking: 'foot-walking',
  cycling: 'cycling-regular',
  transit: 'driving-car', // ORS doesn't support transit natively
};

export async function calculateRoute(
  origin: { latitude: number; longitude: number },
  destination: { latitude: number; longitude: number },
  mode: 'driving' | 'transit' | 'walking' | 'cycling',
  departureTime?: string,
): Promise<RouteResult | null> {
  if (!API_KEY) {
    devWarn('VITE_ORS_API_KEY is not set — routing unavailable.');
    return null;
  }

  if (!isValidCoord(origin.latitude, origin.longitude) ||
      !isValidCoord(destination.latitude, destination.longitude)) {
    devWarn('Invalid coordinates passed to calculateRoute');
    return null;
  }

  const profile = ORS_PROFILE[mode] ?? 'driving-car';

  try {
    const res = await fetch(
      `https://api.openrouteservice.org/v2/directions/${profile}/geojson`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          Authorization: API_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          coordinates: [
            [origin.longitude, origin.latitude],
            [destination.longitude, destination.latitude],
          ],
        }),
      }
    );

    if (!res.ok) {
      devWarn(`Route request failed (${res.status})`);
      return null;
    }

    const data = await res.json();
    const feature = data?.features?.[0];
    if (!feature) return null;

    const summary  = feature.properties?.summary;
    const durationMin = Math.round((summary?.duration ?? 0) / 60);
    const distanceKm  = Math.round(((summary?.distance ?? 0) / 1000) * 10) / 10;

    const start   = departureTime ? new Date(departureTime) : new Date();
    const arrival = new Date(start.getTime() + durationMin * 60_000);

    // Validate geometry before returning
    const geometry = feature.geometry as GeoJSON.LineString;
    if (!geometry?.coordinates || geometry.coordinates.length < 2) return null;

    return {
      duration:           durationMin,
      distance:           distanceKm,
      geometry,
      arrivalTime:        arrival.toISOString(),
      status:             'optimal',
      trafficLevel:       'low',
      congestionSegments: [],
    };
  } catch {
    devWarn('Route network error');
    return null;
  }
}

// ─── Combined convenience wrapper ─────────────────────────────────────────────

export async function geocodeAndCalculateRoute(
  originAddress: string,
  destAddress: string,
  mode: 'driving' | 'transit' | 'walking' | 'cycling',
  departureTime?: string,
): Promise<{
  route: RouteResult;
  originCoords: GeocodedLocation;
  destCoords: GeocodedLocation;
} | null> {
  const [originCoords, destCoords] = await Promise.all([
    geocodeAddress(originAddress),
    geocodeAddress(destAddress),
  ]);

  if (!originCoords || !destCoords) return null;

  const route = await calculateRoute(originCoords, destCoords, mode, departureTime);
  if (!route) return null;

  return { route, originCoords, destCoords };
}
