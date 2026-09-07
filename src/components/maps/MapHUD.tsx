/**
 * MapHUD — Spatial Command Center Overlay
 *
 * Renders as an absolute-positioned overlay on top of the Cesium globe.
 * Three zones:
 *   Left  — MAP LAYERS toggle panel
 *   Right — Contextual intelligence (next event / selected event)
 *   Bottom — Command input bar (✦ Ask SynchroPlan…)
 *
 * Responsive:
 *   Desktop  (lg+)  — both panels always visible
 *   Tablet   (md)   — panels collapsible via toggle buttons
 *   Mobile   (<md)  — bottom-sheet style, panels hidden by default
 */

import React, { useState } from 'react';
import {
  Navigation2, ChevronLeft, ChevronRight, Clock, Crosshair,
  Maximize2, RotateCcw, Zap, ArrowRight, MapPin,
} from 'lucide-react';
import type { Event } from '../../types';
import type { LayerId } from '../../services/maps/cesium/layers';
import { CommandBar } from './CommandBar';
import type { UseCommandBarReturn } from '../../hooks/useCommandBar';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface LayerState {
  id: LayerId;
  label: string;
  icon: React.ReactNode;
  enabled: boolean;
  /** false = layer has no data yet, show as dimmed */
  hasData: boolean;
}

export interface MapHUDProps {
  layers: LayerState[];
  onLayerToggle: (id: LayerId) => void;

  events: Event[];
  selectedEvent: Event | null;
  onEventSelect: (id: string | null) => void;

  isTracking: boolean;
  onFlyTo: () => void;
  onTrack: () => void;
  onOverview: () => void;
  onReset: () => void;

  nextEvent: Event | null;
  travelMinutes: number | null;

  /** Wired command bar hook from CesiumRouteMap */
  commandHook: UseCommandBarReturn;
}

// ─── Shared primitives ────────────────────────────────────────────────────────

function HudPanel({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`bg-[#0a0f1a]/90 border border-white/[0.07] backdrop-blur-md text-white
        shadow-[0_0_0_1px_rgba(255,255,255,0.04),0_8px_32px_rgba(0,0,0,0.6)]
        ${className}`}
    >
      {children}
    </div>
  );
}

function HudLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[10px] font-semibold tracking-[0.12em] uppercase text-slate-500 mb-2">
      {children}
    </p>
  );
}

function StatusDot({ status }: { status: 'ok' | 'warn' | 'crit' }) {
  const colors = { ok: 'bg-emerald-400', warn: 'bg-amber-400', crit: 'bg-red-400' };
  return <span className={`inline-block h-1.5 w-1.5 rounded-full ${colors[status]} shrink-0`} />;
}

function CameraBtn({
  onClick, active = false, title, children,
}: {
  onClick: () => void; active?: boolean; title: string; children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      aria-pressed={active}
      className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium transition-all duration-150
        focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50
        ${active
          ? 'bg-blue-500/30 text-blue-300 border border-blue-500/40'
          : 'bg-white/[0.05] text-slate-400 border border-white/[0.07] hover:bg-white/[0.1] hover:text-white'
        }`}
    >
      {children}
    </button>
  );
}

// ─── Left panel — Map Layers ──────────────────────────────────────────────────

function LayersPanel({
  layers,
  onToggle,
}: {
  layers: LayerState[];
  onToggle: (id: LayerId) => void;
}) {
  return (
    <HudPanel className="rounded-xl w-44 p-3">
      <HudLabel>Map Layers</HudLabel>
      <div className="space-y-0.5">
        {layers.map(layer => (
          <button
            key={layer.id}
            type="button"
            onClick={() => layer.hasData && onToggle(layer.id)}
            disabled={!layer.hasData}
            aria-label={`${layer.enabled ? 'Hide' : 'Show'} ${layer.label} layer`}
            aria-pressed={layer.enabled && layer.hasData}
            className={`w-full flex items-center gap-2.5 px-2 py-1.5 rounded-lg transition-all duration-150 text-left
              focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40
              ${!layer.hasData
                ? 'opacity-30 cursor-not-allowed'
                : layer.enabled
                  ? 'bg-white/[0.06] hover:bg-white/[0.09]'
                  : 'hover:bg-white/[0.04]'
              }`}
          >
            {/* Toggle indicator */}
            <span
              className={`shrink-0 h-3.5 w-3.5 rounded-sm border flex items-center justify-center transition-colors
                ${layer.enabled && layer.hasData
                  ? 'bg-blue-500 border-blue-500'
                  : 'border-white/20 bg-transparent'
                }`}
            >
              {layer.enabled && layer.hasData && (
                <svg viewBox="0 0 10 8" className="h-2 w-2 fill-white">
                  <path d="M1 4l3 3 5-6" stroke="white" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              )}
            </span>

            <span className="text-slate-400 shrink-0">{layer.icon}</span>

            <span className={`text-[12px] font-medium truncate ${
              layer.enabled && layer.hasData ? 'text-slate-200' : 'text-slate-500'
            }`}>
              {layer.label}
            </span>
          </button>
        ))}
      </div>
    </HudPanel>
  );
}

// ─── Right panel — Contextual Intelligence ────────────────────────────────────

function NextEventCard({ event, travelMinutes }: { event: Event; travelMinutes: number | null }) {
  const start = new Date(event.startTime);
  const now = Date.now();
  const minsUntil = Math.round((start.getTime() - now) / 60_000);
  const bufferMin = travelMinutes != null ? minsUntil - travelMinutes : null;

  const status: 'ok' | 'warn' | 'crit' =
    bufferMin == null ? 'ok' :
    bufferMin < 0 ? 'crit' :
    bufferMin < 15 ? 'warn' : 'ok';

  return (
    <div className="space-y-2">
      <HudLabel>Next Event</HudLabel>
      <div className="space-y-1.5">
        <p className="text-[13px] font-semibold text-white leading-tight line-clamp-2">
          {event.title}
        </p>
        <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
          <Clock className="h-3 w-3 shrink-0" />
          {start.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
          <span className="text-slate-600">·</span>
          <span className={minsUntil < 30 ? 'text-amber-400' : 'text-slate-400'}>
            in {minsUntil < 60 ? `${minsUntil}m` : `${Math.floor(minsUntil / 60)}h ${minsUntil % 60}m`}
          </span>
        </div>
        {travelMinutes != null && (
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <Navigation2 className="h-3 w-3 shrink-0" />
            {travelMinutes}m travel
            {bufferMin != null && (
              <span className={`ml-auto flex items-center gap-1 ${
                status === 'crit' ? 'text-red-400' :
                status === 'warn' ? 'text-amber-400' : 'text-emerald-400'
              }`}>
                <StatusDot status={status} />
                {bufferMin < 0 ? `${Math.abs(bufferMin)}m late` : `${bufferMin}m buffer`}
              </span>
            )}
          </div>
        )}
        <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
          <MapPin className="h-3 w-3 shrink-0" />
          <span className="truncate">{event.location}</span>
        </div>
      </div>
    </div>
  );
}

function SelectedEventCard({
  event,
  isTracking,
  onFlyTo,
  onTrack,
  onDeselect,
}: {
  event: Event;
  isTracking: boolean;
  onFlyTo: () => void;
  onTrack: () => void;
  onDeselect: () => void;
}) {
  const priorityStyle = {
    high:   'text-red-400 bg-red-500/10 border-red-500/20',
    medium: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
    low:    'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
  }[event.priority];

  return (
    <div className="space-y-2.5">
      <div className="flex items-start justify-between gap-1">
        <HudLabel>Selected</HudLabel>
        <button
          type="button"
          onClick={onDeselect}
          aria-label="Deselect event"
          className="text-slate-600 hover:text-slate-400 transition-colors duration-150 -mt-0.5
            focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 rounded"
        >
          <svg viewBox="0 0 12 12" className="h-3 w-3 fill-current" aria-hidden="true">
            <path d="M1 1l10 10M11 1L1 11" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round"/>
          </svg>
        </button>
      </div>

      <div className="space-y-1.5">
        <p className="text-[13px] font-semibold text-white leading-tight line-clamp-2">
          {event.title}
        </p>
        <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
          <Clock className="h-3 w-3 shrink-0" />
          {new Date(event.startTime).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
          <ArrowRight className="h-2.5 w-2.5 text-slate-600" />
          {new Date(event.endTime).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
          <MapPin className="h-3 w-3 shrink-0" />
          <span className="truncate">{event.location}</span>
        </div>
        <span className={`inline-flex text-[10px] font-semibold px-1.5 py-0.5 rounded border ${priorityStyle}`}>
          {event.priority}
        </span>
      </div>

      {/* Action row */}
      <div className="flex gap-1.5 pt-0.5">
        <button
          type="button"
          onClick={onFlyTo}
          aria-label={`Fly camera to ${event.title}`}
          className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg
            bg-blue-500/20 border border-blue-500/30 text-blue-300 text-[11px] font-semibold
            hover:bg-blue-500/30 transition-colors duration-150
            focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50"
        >
          <Navigation2 className="h-3 w-3" aria-hidden="true" />
          Fly To
        </button>
        <button
          type="button"
          onClick={onTrack}
          aria-label={isTracking ? 'Stop tracking' : `Track ${event.title}`}
          aria-pressed={isTracking}
          className={`flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg
            border text-[11px] font-semibold transition-colors duration-150
            focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50
            ${isTracking
              ? 'bg-blue-500/30 border-blue-500/40 text-blue-300'
              : 'bg-white/[0.05] border-white/[0.08] text-slate-400 hover:bg-white/[0.1] hover:text-white'
            }`}
        >
          <Crosshair className="h-3 w-3" aria-hidden="true" />
          {isTracking ? 'Tracking' : 'Track'}
        </button>
        <button
          type="button"
          aria-label={`Optimize route to ${event.title}`}
          className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg
            bg-white/[0.05] border border-white/[0.08] text-slate-400 text-[11px] font-semibold
            hover:bg-white/[0.1] hover:text-white transition-colors duration-150
            focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/20"
        >
          <Zap className="h-3 w-3" aria-hidden="true" />
          Optimize
        </button>
      </div>
    </div>
  );
}

function ContextPanel({
  nextEvent,
  travelMinutes,
  selectedEvent,
  isTracking,
  onFlyTo,
  onTrack,
  onEventDeselect,
  onOverview,
  onReset,
}: {
  nextEvent: Event | null;
  travelMinutes: number | null;
  selectedEvent: Event | null;
  isTracking: boolean;
  onFlyTo: () => void;
  onTrack: () => void;
  onEventDeselect: () => void;
  onOverview: () => void;
  onReset: () => void;
}) {
  return (
    <HudPanel className="rounded-xl w-52 p-3 space-y-3">
      {/* Camera controls row */}
      <div className="flex gap-1">
        <CameraBtn onClick={onOverview} title="Overview — fit all entities">
          <Maximize2 className="h-3 w-3" />
          Overview
        </CameraBtn>
        <CameraBtn onClick={onReset} title="Reset camera">
          <RotateCcw className="h-3 w-3" />
          Reset
        </CameraBtn>
      </div>

      {/* Divider */}
      <div className="border-t border-white/[0.06]" />

      {/* Selected event takes priority */}
      {selectedEvent ? (
        <SelectedEventCard
          event={selectedEvent}
          isTracking={isTracking}
          onFlyTo={onFlyTo}
          onTrack={onTrack}
          onDeselect={onEventDeselect}
        />
      ) : nextEvent ? (
        <NextEventCard event={nextEvent} travelMinutes={travelMinutes} />
      ) : (
        <div className="text-center py-2">
          <p className="text-[11px] text-slate-600">No upcoming events</p>
        </div>
      )}
    </HudPanel>
  );
}

// ─── Collapse toggle ──────────────────────────────────────────────────────────

function CollapseToggle({
  side,
  collapsed,
  onClick,
}: {
  side: 'left' | 'right';
  collapsed: boolean;
  onClick: () => void;
}) {
  const Icon = side === 'left'
    ? (collapsed ? ChevronRight : ChevronLeft)
    : (collapsed ? ChevronLeft : ChevronRight);
  const label = collapsed ? `Expand ${side} panel` : `Collapse ${side} panel`;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-expanded={!collapsed}
      className="h-7 w-5 flex items-center justify-center
        bg-[#0a0f1a]/80 border border-white/[0.07] rounded
        text-slate-500 hover:text-slate-300 transition-colors duration-150 backdrop-blur-sm
        focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
    >
      <Icon className="h-3 w-3" aria-hidden="true" />
    </button>
  );
}

// ─── Main HUD ─────────────────────────────────────────────────────────────────

export function MapHUD({
  layers,
  onLayerToggle,
  events,
  selectedEvent,
  onEventSelect,
  isTracking,
  onFlyTo,
  onTrack,
  onOverview,
  onReset,
  nextEvent,
  travelMinutes,
  commandHook,
}: MapHUDProps) {
  const [leftCollapsed, setLeftCollapsed]   = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);

  return (
    <div className="absolute inset-0 pointer-events-none z-10 flex flex-col">
      {/* ── Middle row: left panel + right panel ── */}
      <div className="flex-1 flex items-start justify-between p-3 gap-2 min-h-0">

        {/* Left — layers */}
        <div className="flex items-start gap-1 pointer-events-auto">
          {!leftCollapsed && (
            <LayersPanel layers={layers} onToggle={onLayerToggle} />
          )}
          <div className="hidden md:flex items-center self-center">
            <CollapseToggle
              side="left"
              collapsed={leftCollapsed}
              onClick={() => setLeftCollapsed(v => !v)}
            />
          </div>
        </div>

        {/* Right — context */}
        <div className="flex items-start gap-1 pointer-events-auto">
          <div className="hidden md:flex items-center self-center">
            <CollapseToggle
              side="right"
              collapsed={rightCollapsed}
              onClick={() => setRightCollapsed(v => !v)}
            />
          </div>
          {!rightCollapsed && (
            <ContextPanel
              nextEvent={nextEvent}
              travelMinutes={travelMinutes}
              selectedEvent={selectedEvent}
              isTracking={isTracking}
              onFlyTo={onFlyTo}
              onTrack={onTrack}
              onEventDeselect={() => onEventSelect(null)}
              onOverview={onOverview}
              onReset={onReset}
            />
          )}
        </div>
      </div>

      {/* ── Bottom command bar ── */}
      <div className="px-3 pb-3 pointer-events-auto">
        <CommandBar hook={commandHook} />
      </div>
    </div>
  );
}
