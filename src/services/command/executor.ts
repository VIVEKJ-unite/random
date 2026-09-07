/**
 * SynchroPlan Command Executor
 *
 * Takes a CommandIntent and a set of action callbacks, performs the real
 * application state change, and returns a CommandResult with a reply string.
 *
 * All actions are synchronous callbacks injected from the component layer —
 * the executor itself has no React dependencies and is fully testable.
 */

import type { CommandIntent } from './interpreter';
import type { Event } from '../../types';
import type { LayerId } from '../maps/cesium/layers';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface CommandResult {
  /** Short reply shown in the command bar feedback line */
  reply: string;
  /** true = command was understood and acted on */
  handled: boolean;
}

/** All side-effect callbacks the executor may call */
export interface CommandActions {
  events: Event[];
  selectEvent: (id: string | null) => void;
  flyToEvent: (id: string) => void;
  trackEvent: (id: string) => void;
  stopTracking: () => void;
  showOverview: () => void;
  resetMap: () => void;
  toggleLayer: (id: LayerId) => void;
  enableLayer: (id: LayerId) => void;
  isTracking: boolean;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function nextEvent(events: Event[]): Event | null {
  const now = Date.now();
  return (
    events
      .filter(e => new Date(e.startTime).getTime() > now)
      .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())[0] ?? null
  );
}

function todayEvents(events: Event[]): Event[] {
  const today = new Date().toDateString();
  return events.filter(e => new Date(e.startTime).toDateString() === today);
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

/** Parse a loose time string like "6 pm", "18:00", "6:30 pm" into a Date today */
function parseTimeToday(raw: string): Date | null {
  const cleaned = raw.trim().toLowerCase();
  const match = cleaned.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
  if (!match) return null;
  let hours = parseInt(match[1], 10);
  const mins = parseInt(match[2] ?? '0', 10);
  const meridiem = match[3];
  if (meridiem === 'pm' && hours < 12) hours += 12;
  if (meridiem === 'am' && hours === 12) hours = 0;
  const d = new Date();
  d.setHours(hours, mins, 0, 0);
  return d;
}

// ─── Executor ─────────────────────────────────────────────────────────────────

export function execute(intent: CommandIntent, actions: CommandActions): CommandResult {
  const { events, selectEvent, flyToEvent, trackEvent, stopTracking,
          showOverview, resetMap, toggleLayer, enableLayer, isTracking } = actions;

  switch (intent.type) {

    case 'SHOW_NEXT_EVENT': {
      const ev = nextEvent(events);
      if (!ev) return { reply: 'No upcoming events found.', handled: true };
      selectEvent(ev.id);
      if (typeof ev.latitude === 'number') flyToEvent(ev.id);
      return {
        reply: `Next: ${ev.title} at ${formatTime(ev.startTime)}`,
        handled: true,
      };
    }

    case 'SHOW_SCHEDULE': {
      let filtered = todayEvents(events);

      // Apply time filter if present
      if (intent.timeFilter?.before) {
        const cutoff = parseTimeToday(intent.timeFilter.before);
        if (cutoff) filtered = filtered.filter(e => new Date(e.startTime) < cutoff);
      }
      if (intent.timeFilter?.after) {
        const cutoff = parseTimeToday(intent.timeFilter.after);
        if (cutoff) filtered = filtered.filter(e => new Date(e.startTime) > cutoff);
      }

      if (filtered.length === 0) return { reply: 'No events match that filter.', handled: true };

      // Select the first one and show overview of all
      selectEvent(filtered[0].id);
      showOverview();
      return {
        reply: `${filtered.length} event${filtered.length > 1 ? 's' : ''} today`,
        handled: true,
      };
    }

    case 'FLY_TO_EVENT': {
      const ev = nextEvent(events);
      if (!ev) return { reply: 'No upcoming events to fly to.', handled: true };
      selectEvent(ev.id);
      if (typeof ev.latitude === 'number') {
        flyToEvent(ev.id);
        return { reply: `Flying to ${ev.title}`, handled: true };
      }
      return { reply: `${ev.title} has no map coordinates yet.`, handled: true };
    }

    case 'TRACK_EVENT': {
      if (isTracking) {
        stopTracking();
        return { reply: 'Tracking stopped.', handled: true };
      }
      const ev = nextEvent(events);
      if (!ev) return { reply: 'No upcoming events to track.', handled: true };
      selectEvent(ev.id);
      if (typeof ev.latitude === 'number') {
        trackEvent(ev.id);
        return { reply: `Tracking ${ev.title}`, handled: true };
      }
      return { reply: `${ev.title} has no map coordinates yet.`, handled: true };
    }

    case 'SHOW_ROUTE': {
      enableLayer('routes');
      return { reply: 'Routes layer enabled.', handled: true };
    }

    case 'SHOW_PLACES': {
      enableLayer('places');
      return { reply: 'Nearby places layer enabled.', handled: true };
    }

    case 'SHOW_CONFLICTS': {
      const today = todayEvents(events);
      // Simple overlap detection
      const conflicts: string[] = [];
      const sorted = [...today].sort(
        (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
      );
      for (let i = 0; i < sorted.length - 1; i++) {
        if (new Date(sorted[i].endTime) > new Date(sorted[i + 1].startTime)) {
          conflicts.push(`${sorted[i].title} ↔ ${sorted[i + 1].title}`);
        }
      }
      if (conflicts.length === 0) return { reply: 'No conflicts detected today.', handled: true };
      // Select the first conflicting event
      selectEvent(sorted[0].id);
      if (typeof sorted[0].latitude === 'number') flyToEvent(sorted[0].id);
      return {
        reply: `${conflicts.length} conflict${conflicts.length > 1 ? 's' : ''}: ${conflicts[0]}`,
        handled: true,
      };
    }

    case 'TOGGLE_LAYER': {
      if (intent.layerId) {
        toggleLayer(intent.layerId as LayerId);
        return { reply: `Layer toggled: ${intent.layerId}`, handled: true };
      }
      return { reply: 'Which layer?', handled: false };
    }

    case 'OVERVIEW': {
      showOverview();
      return { reply: 'Showing overview of all entities.', handled: true };
    }

    case 'RESET_MAP': {
      resetMap();
      return { reply: 'Camera reset to home view.', handled: true };
    }

    case 'UNKNOWN':
    default:
      return {
        reply: `I didn't understand "${intent.raw}". Try: "show next meeting", "track my event", "overview".`,
        handled: false,
      };
  }
}
