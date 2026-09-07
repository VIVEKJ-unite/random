/**
 * CommandBar — SynchroPlan spatial command input
 *
 * Hardening:
 *   - suggestion chips submit their own text directly (no stale closure)
 *   - full aria-label on all interactive elements
 *   - keyboard: Enter submits, Escape clears, Tab navigates chips
 *   - result feedback includes text icon (not colour-only)
 *   - focus-visible ring on all buttons
 */

import React, { useRef, useEffect, useCallback } from 'react';
import { Mic, MicOff, Loader2, Sparkles, CheckCircle2, AlertCircle } from 'lucide-react';
import type { UseCommandBarReturn } from '../../hooks/useCommandBar';

const SUGGESTIONS = [
  'Show next meeting',
  "Today's schedule",
  'Track my next event',
  'Show conflicts',
  'Overview',
  'Reset map',
];

export interface CommandBarProps {
  hook: UseCommandBarReturn;
}

export function CommandBar({ hook }: CommandBarProps) {
  const {
    value, setValue, submit, result, isProcessing,
    voiceSupported, voiceState, startVoice, stopVoice,
  } = hook;

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (voiceState === 'idle' && value) inputRef.current?.focus();
  }, [voiceState, value]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter')  { e.preventDefault(); submit(); }
    if (e.key === 'Escape') { e.preventDefault(); setValue(''); }
  };

  // Chips submit their own text directly — avoids stale value closure
  const submitText = useCallback((text: string) => {
    setValue(text);
    // Use a microtask so setValue flushes before submit reads valueRef
    Promise.resolve().then(() => submit());
  }, [setValue, submit]);

  const isListening = voiceState === 'listening';
  const isVoiceErr  = voiceState === 'error';

  return (
    <div
      className="flex flex-col gap-1.5 w-full max-w-2xl mx-auto"
      role="search"
      aria-label="SynchroPlan command input"
    >
      {/* ── Result feedback ── */}
      {result && (
        <div
          role="status"
          aria-live="polite"
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-[12px] font-medium
            transition-all duration-200
            ${result.handled
              ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-300'
              : 'bg-amber-500/10 border border-amber-500/20 text-amber-300'
            }`}
        >
          {result.handled
            ? <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
            : <AlertCircle  className="h-3 w-3 shrink-0" aria-hidden="true" />
          }
          <span>{result.reply}</span>
        </div>
      )}

      {/* ── Main input row ── */}
      <div
        className="flex items-center gap-2.5 bg-[#0a0f1a]/90 border border-white/[0.07]
          backdrop-blur-md rounded-xl px-3.5 py-2
          shadow-[0_0_0_1px_rgba(255,255,255,0.04),0_8px_32px_rgba(0,0,0,0.6)]
          focus-within:border-blue-500/40 transition-colors duration-150"
      >
        <Sparkles
          className="h-3.5 w-3.5 text-blue-400 shrink-0"
          aria-hidden="true"
        />

        <input
          ref={inputRef}
          type="text"
          role="searchbox"
          aria-label="Ask SynchroPlan a command"
          aria-autocomplete="list"
          value={value}
          onChange={e => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={isListening ? 'Listening…' : 'Ask SynchroPlan…'}
          className="flex-1 bg-transparent text-[13px] text-slate-200 placeholder:text-slate-600
            outline-none caret-blue-400 font-medium min-w-0
            focus-visible:outline-none"
        />

        {isProcessing && (
          <Loader2
            className="h-3.5 w-3.5 text-blue-400 animate-spin shrink-0"
            aria-label="Processing command"
          />
        )}

        {voiceSupported && (
          <button
            type="button"
            onClick={isListening ? stopVoice : startVoice}
            aria-label={isListening ? 'Stop voice input' : 'Start voice input'}
            aria-pressed={isListening}
            className={`shrink-0 h-6 w-6 flex items-center justify-center rounded-lg
              transition-all duration-150
              focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60
              ${isListening
                ? 'bg-red-500/20 text-red-400 border border-red-500/30 animate-pulse'
                : isVoiceErr
                  ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                  : 'bg-white/[0.05] text-slate-500 border border-white/[0.07] hover:bg-white/[0.1] hover:text-slate-300'
              }`}
          >
            {isVoiceErr
              ? <MicOff className="h-3 w-3" aria-hidden="true" />
              : <Mic    className="h-3 w-3" aria-hidden="true" />
            }
          </button>
        )}

        {value && !isProcessing && (
          <kbd
            className="shrink-0 text-[10px] text-slate-600 font-mono
              border border-white/[0.07] rounded px-1.5 py-0.5 select-none"
            aria-hidden="true"
          >
            ↵
          </kbd>
        )}
      </div>

      {/* ── Suggestion chips ── */}
      {!value && !result && (
        <div
          className="flex gap-1.5 flex-wrap"
          role="list"
          aria-label="Command suggestions"
        >
          {SUGGESTIONS.map(s => (
            <button
              key={s}
              type="button"
              role="listitem"
              onClick={() => submitText(s)}
              aria-label={`Run command: ${s}`}
              className="text-[11px] text-slate-500 border border-white/[0.06] rounded-full
                px-2.5 py-0.5 bg-white/[0.03] hover:bg-white/[0.07] hover:text-slate-300
                transition-colors duration-150 backdrop-blur-sm
                focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50
                focus-visible:text-slate-300"
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
