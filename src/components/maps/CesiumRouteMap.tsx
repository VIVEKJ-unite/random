/**
 * CesiumRouteMap — Spatial Command Center
 *
 * Integrates:
 *   - MapHUD overlay (layers, context panel, command bar)
 *   - Layer visibility system
 *   - Camera controls (fly-to, track, overview, reset)
 *   - User location pin
 *   - Command interpreter + executor via useCommandBar
 */

import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { Loader2, AlertCircle, Globe } from 'lucide-react';
import { Calendar, Route as RouteIcon, MapPin, ShieldAlert, Navigation2 } from 'lucide-react';
import { useCesiumViewer } from '../../hooks/useCesiumViewer';
import {
  upsertPin, clearPins,
  upsertRoute, removeRouteEntity,
  upsertEventMarker, clearEventMarkers,
  registerClickHandler,
} from '../../services/maps/cesium/entities';
import {
  flyToBounds, flyToPoint,
  flyToEvent, flyToOverview, resetCamera,
} from '../../services/maps/cesium/camera';
import {
  startTracking, stopTracking, TRACKING_NONE, type MapTrackingState,
} from '../../services/maps/cesium/tracking';
import {
  setLayerVisible, upsertUserLocationPin, type LayerId,
} from '../../services/maps/cesium/layers';
import { getUserLocation } from '../../services/location/userLocation';
import { MapHUD, type LayerState } from './MapHUD';
import { useCommandBar } from '../../hooks/useCommandBar';
import type { CommandActions } from '../../services/command/executor';
import type { Event } from '../../types';

// ─── Public types ─────────────────────────────────────────────────────────────

export interface MapMarker {
  longitude: number;
  latitude: number;
  label: string;
  color?: string;
}

export interface CesiumRouteMapProps {
  routeGeometry?: GeoJSON.LineString | null;
  markers?: MapMarker[];
  congestion?: string[];
  events?: Event[];
  selectedEventId?: string | null;
  onEventSelect?: (eventId: string | null) => void;
  className?: string;
}

// ─── Layer metadata ───────────────────────────────────────────────────────────

const LAYER_META: { id: LayerId; label: string; icon: React.ReactNode }[] = [
  { id: 'schedule',     label: 'Schedule',    icon: <Calendar    className="h-3 w-3" /> },
  { id: 'routes',       label: 'Routes',      icon: <RouteIcon   className="h-3 w-3" /> },
  { id: 'places',       label: 'Places',      icon: <MapPin      className="h-3 w-3" /> },
  { id: 'userLocation', label: 'My Location', icon: <Navigation2 className="h-3 w-3" /> },
  { id: 'conflicts',    label: 'Conflicts',   icon: <ShieldAlert className="h-3 w-3" /> },
];

// ─── Component ────────────────────────────────────────────────────────────────

export function CesiumRouteMap({
  routeGeometry,
  markers = [],
  events = [],
  selectedEventId = null,
  onEventSelect,
  className = '',
}: CesiumRouteMapProps) {
  const { containerRef, viewer, isLoading, error } = useCesiumViewer();

  const [layerEnabled, setLayerEnabled] = useState<Record<LayerId, boolean>>({
    schedule:     true,
    routes:       true,
    places:       false,
    userLocation: false,
    conflicts:    false,
  });

  const [tracking, setTracking] = useState<MapTrackingState>(TRACKING_NONE);

  const prevRouteRef     = useRef<GeoJSON.LineString | null | undefined>(undefined);
  const prevMarkersRef   = useRef<string>('');
  const prevEventsRef    = useRef<string>('');
  const prevSelectedRef  = useRef<string | null>(null);
  const cleanupClickRef  = useRef<(() => void) | null>(null);
  const didInitialFlyRef = useRef(false);

  // ── Click handler ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (!viewer) return;
    cleanupClickRef.current = registerClickHandler(viewer, (eventId) => {
      onEventSelect?.(eventId === selectedEventId ? null : eventId);
    });
    return () => { cleanupClickRef.current?.(); cleanupClickRef.current = null; };
  }, [viewer]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Route polyline ─────────────────────────────────────────────────────────
  useEffect(() => {
    if (!viewer) return;
    if (routeGeometry) {
      upsertRoute(viewer, { geometry: routeGeometry });
      prevRouteRef.current = routeGeometry;
    } else if (prevRouteRef.current) {
      removeRouteEntity(viewer);
      prevRouteRef.current = null;
    }
    setLayerVisible(viewer, 'routes', layerEnabled.routes);
  }, [viewer, routeGeometry]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Origin / destination pins ──────────────────────────────────────────────
  useEffect(() => {
    if (!viewer) return;
    const key = JSON.stringify(markers);
    if (key === prevMarkersRef.current) return;
    prevMarkersRef.current = key;
    clearPins(viewer);
    markers.forEach((m, i) => {
      upsertPin(viewer, {
        id: `pin-${i}`,
        longitude: m.longitude,
        latitude: m.latitude,
        label: m.label,
        color: m.color ?? '#3b82f6',
      });
    });
    setLayerVisible(viewer, 'routes', layerEnabled.routes);
  }, [viewer, markers]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Event markers ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (!viewer) return;
    const mappable = events.filter(
      e => typeof e.latitude === 'number' && typeof e.longitude === 'number'
    );
    const key    = mappable.map(e => `${e.id}:${e.latitude}:${e.longitude}:${e.priority}`).join('|');
    const selKey = selectedEventId ?? '';
    if (key === prevEventsRef.current && selKey === prevSelectedRef.current) return;
    prevEventsRef.current   = key;
    prevSelectedRef.current = selKey;
    clearEventMarkers(viewer);
    mappable.forEach(e => {
      upsertEventMarker(viewer, {
        id: e.id,
        longitude: e.longitude!,
        latitude: e.latitude!,
        title: e.title,
        startTime: e.startTime,
        priority: e.priority,
        selected: e.id === selectedEventId,
      });
    });
    setLayerVisible(viewer, 'schedule', layerEnabled.schedule);
  }, [viewer, events, selectedEventId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Camera fly-to ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (!viewer || tracking.mode !== 'none') return;

    if (routeGeometry?.coordinates && routeGeometry.coordinates.length >= 2) {
      const coords: [number, number][] = routeGeometry.coordinates.map(c => [c[0], c[1]]);
      markers.forEach(m => coords.push([m.longitude, m.latitude]));
      flyToBounds(viewer, { coordinates: coords });
      return;
    }

    if (selectedEventId) {
      const ev = events.find(e => e.id === selectedEventId);
      if (ev && typeof ev.latitude === 'number' && typeof ev.longitude === 'number') {
        flyToEvent(viewer, ev.longitude, ev.latitude);
        return;
      }
    }

    if (!didInitialFlyRef.current) {
      const mappable = events.filter(
        e => typeof e.latitude === 'number' && typeof e.longitude === 'number'
      );
      if (mappable.length >= 2) {
        didInitialFlyRef.current = true;
        flyToBounds(viewer, {
          coordinates: mappable.map(e => [e.longitude!, e.latitude!]),
          padding: 0.4,
        });
      } else if (mappable.length === 1) {
        didInitialFlyRef.current = true;
        flyToPoint(viewer, {
          longitude: mappable[0].longitude!,
          latitude: mappable[0].latitude!,
          height: 12_000,
        });
      }
    }
  }, [viewer, routeGeometry, selectedEventId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Stop tracking when selection cleared ──────────────────────────────────
  useEffect(() => {
    if (!selectedEventId && tracking.mode !== 'none' && viewer) {
      stopTracking(viewer);
      setTracking(TRACKING_NONE);
    }
  }, [selectedEventId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Layer toggle ───────────────────────────────────────────────────────────
  const handleLayerToggle = useCallback((id: LayerId) => {
    setLayerEnabled(prev => {
      const next = { ...prev, [id]: !prev[id] };
      if (viewer && !viewer.isDestroyed()) {
        setLayerVisible(viewer, id, next[id]);
        if (id === 'userLocation' && next[id]) {
          getUserLocation()
            .then(({ latitude, longitude }) => upsertUserLocationPin(viewer, latitude, longitude))
            .catch(() => setLayerEnabled(p => ({ ...p, userLocation: false })));
        }
      }
      return next;
    });
  }, [viewer]);

  // ── Camera handlers ────────────────────────────────────────────────────────
  const handleOverview = useCallback(() => {
    if (!viewer) return;
    if (tracking.mode !== 'none') { stopTracking(viewer); setTracking(TRACKING_NONE); }
    flyToOverview(viewer);
  }, [viewer, tracking]);

  const handleReset = useCallback(() => {
    if (!viewer) return;
    if (tracking.mode !== 'none') { stopTracking(viewer); setTracking(TRACKING_NONE); }
    resetCamera(viewer);
  }, [viewer, tracking]);

  const handleFlyTo = useCallback(() => {
    if (!viewer || !selectedEventId) return;
    const ev = events.find(e => e.id === selectedEventId);
    if (ev && typeof ev.latitude === 'number' && typeof ev.longitude === 'number') {
      flyToEvent(viewer, ev.longitude, ev.latitude);
    }
  }, [viewer, selectedEventId, events]);

  const handleTrack = useCallback(() => {
    if (!viewer || !selectedEventId) return;
    if (tracking.mode !== 'none') {
      stopTracking(viewer);
      setTracking(TRACKING_NONE);
      return;
    }
    const ev = events.find(e => e.id === selectedEventId);
    const next = startTracking(viewer, `event-${selectedEventId}`, ev?.title ?? selectedEventId);
    setTracking(next);
  }, [viewer, selectedEventId, tracking, events]);

  // ── Command actions — stable proxy backed by a live ref ───────────────────
  const actionsRef = useRef<CommandActions>({
    events: [],
    isTracking: false,
    selectEvent:  () => {},
    flyToEvent:   () => {},
    trackEvent:   () => {},
    stopTracking: () => {},
    showOverview: () => {},
    resetMap:     () => {},
    toggleLayer:  () => {},
    enableLayer:  () => {},
  });

  // Update ref every render so callbacks always see latest state/props
  actionsRef.current = {
    events,
    isTracking: tracking.mode !== 'none',
    selectEvent: (id) => onEventSelect?.(id),
    flyToEvent: (id) => {
      if (!viewer) return;
      const ev = events.find(e => e.id === id);
      if (ev && typeof ev.latitude === 'number' && typeof ev.longitude === 'number') {
        flyToEvent(viewer, ev.longitude, ev.latitude);
      }
    },
    trackEvent: (id) => {
      if (!viewer) return;
      const ev = events.find(e => e.id === id);
      const next = startTracking(viewer, `event-${id}`, ev?.title ?? id);
      setTracking(next);
    },
    stopTracking: () => {
      if (!viewer) return;
      stopTracking(viewer);
      setTracking(TRACKING_NONE);
    },
    showOverview: () => {
      if (!viewer) return;
      if (tracking.mode !== 'none') { stopTracking(viewer); setTracking(TRACKING_NONE); }
      flyToOverview(viewer);
    },
    resetMap: () => {
      if (!viewer) return;
      if (tracking.mode !== 'none') { stopTracking(viewer); setTracking(TRACKING_NONE); }
      resetCamera(viewer);
    },
    toggleLayer: (id) => handleLayerToggle(id),
    enableLayer: (id) => {
      setLayerEnabled(prev => {
        if (prev[id]) return prev;
        const next = { ...prev, [id]: true };
        if (viewer && !viewer.isDestroyed()) setLayerVisible(viewer, id, true);
        return next;
      });
    },
  };

  // Stable proxy — created once, reads from actionsRef at call time
  const stableActions = useMemo<CommandActions>(() => ({
    get events()     { return actionsRef.current.events; },
    get isTracking() { return actionsRef.current.isTracking; },
    selectEvent:  (id)  => actionsRef.current.selectEvent(id),
    flyToEvent:   (id)  => actionsRef.current.flyToEvent(id),
    trackEvent:   (id)  => actionsRef.current.trackEvent(id),
    stopTracking: ()    => actionsRef.current.stopTracking(),
    showOverview: ()    => actionsRef.current.showOverview(),
    resetMap:     ()    => actionsRef.current.resetMap(),
    toggleLayer:  (id)  => actionsRef.current.toggleLayer(id),
    enableLayer:  (id)  => actionsRef.current.enableLayer(id),
  }), []); // eslint-disable-line react-hooks/exhaustive-deps

  const commandHook = useCommandBar(stableActions);

  // ── Derived ────────────────────────────────────────────────────────────────
  const mappableEvents = events.filter(
    e => typeof e.latitude === 'number' && typeof e.longitude === 'number'
  );
  const hasRoute = !!routeGeometry || markers.length > 0;

  const layers: LayerState[] = useMemo(() => LAYER_META.map(meta => ({
    ...meta,
    enabled: layerEnabled[meta.id],
    hasData:
      meta.id === 'schedule'     ? mappableEvents.length > 0 :
      meta.id === 'routes'       ? hasRoute :
      meta.id === 'userLocation' ? true :
      false,
  })), [layerEnabled, mappableEvents.length, hasRoute]);

  const nextEvent = useMemo(() => {
    const now = Date.now();
    return events
      .filter(e => new Date(e.startTime).getTime() > now)
      .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())[0] ?? null;
  }, [events]);

  const selectedEvent = selectedEventId
    ? events.find(e => e.id === selectedEventId) ?? null
    : null;

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div
      className={`relative rounded-xl overflow-hidden border border-white/[0.06] shadow-2xl ${className}`}
      style={{ minHeight: '300px', background: '#0a0f1a' }}
    >
      <div ref={containerRef} style={{ width: '100%', height: '100%', minHeight: '300px' }} />

      {isLoading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0a0f1a] text-white z-20">
          <Loader2 className="h-7 w-7 animate-spin mb-3 text-blue-400" />
          <p className="text-sm font-medium text-slate-300">Initialising globe…</p>
        </div>
      )}

      {error && !isLoading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0a0f1a] text-white z-20 p-6">
          <AlertCircle className="h-7 w-7 mb-3 text-red-400" />
          <p className="text-sm font-medium text-red-300">Map failed to load</p>
          <p className="text-xs text-slate-500 mt-1 text-center max-w-xs">{error}</p>
        </div>
      )}

      {!isLoading && !error && (
        <div className="absolute top-3 right-3 z-[5] flex items-center gap-1.5
          bg-[#0a0f1a]/70 text-white text-[10px] font-semibold px-2 py-1 rounded-full
          backdrop-blur-sm border border-white/[0.07] pointer-events-none">
          <Globe className="h-3 w-3 text-blue-400" />
          3D
        </div>
      )}

      {!isLoading && !error && (
        <MapHUD
          layers={layers}
          onLayerToggle={handleLayerToggle}
          events={events}
          selectedEvent={selectedEvent}
          onEventSelect={onEventSelect ?? (() => {})}
          isTracking={tracking.mode !== 'none'}
          onFlyTo={handleFlyTo}
          onTrack={handleTrack}
          onOverview={handleOverview}
          onReset={handleReset}
          nextEvent={nextEvent}
          travelMinutes={null}
          commandHook={commandHook}
        />
      )}
    </div>
  );
}
