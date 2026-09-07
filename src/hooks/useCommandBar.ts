/**
 * useCommandBar
 *
 * Hardening:
 *   - submit uses a ref for value to avoid stale closure
 *   - auto-clear setTimeout tracked and cancelled on unmount
 *   - voice recognition abort on unmount
 *   - actions ref pattern prevents stale callbacks
 */

import { useState, useRef, useCallback, useEffect } from 'react';
import { interpret } from '../services/command/interpreter';
import { execute, type CommandActions, type CommandResult } from '../services/command/executor';

export type VoiceState = 'idle' | 'listening' | 'error';

export interface UseCommandBarReturn {
  value: string;
  setValue: (v: string) => void;
  submit: () => void;
  result: CommandResult | null;
  isProcessing: boolean;
  voiceSupported: boolean;
  voiceState: VoiceState;
  startVoice: () => void;
  stopVoice: () => void;
}

declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecognition;
    webkitSpeechRecognition?: new () => SpeechRecognition;
  }
  interface SpeechRecognition extends EventTarget {
    continuous: boolean;
    interimResults: boolean;
    lang: string;
    start(): void;
    stop(): void;
    abort(): void;
    onresult: ((e: SpeechRecognitionEvent) => void) | null;
    onerror: ((e: SpeechRecognitionErrorEvent) => void) | null;
    onend: (() => void) | null;
  }
  interface SpeechRecognitionEvent extends Event {
    results: SpeechRecognitionResultList;
  }
  interface SpeechRecognitionResultList {
    readonly length: number;
    item(index: number): SpeechRecognitionResult;
    [index: number]: SpeechRecognitionResult;
  }
  interface SpeechRecognitionResult {
    readonly isFinal: boolean;
    readonly length: number;
    item(index: number): SpeechRecognitionAlternative;
    [index: number]: SpeechRecognitionAlternative;
  }
  interface SpeechRecognitionAlternative {
    readonly transcript: string;
    readonly confidence: number;
  }
  interface SpeechRecognitionErrorEvent extends Event {
    readonly error: string;
  }
}

export function useCommandBar(actions: CommandActions): UseCommandBarReturn {
  const [value, setValueState]  = useState('');
  const [result, setResult]     = useState<CommandResult | null>(null);
  const [isProcessing, setProc] = useState(false);
  const [voiceState, setVoice]  = useState<VoiceState>('idle');

  // Refs to avoid stale closures
  const valueRef       = useRef('');
  const actionsRef     = useRef(actions);
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const clearTimerRef  = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Keep refs current
  actionsRef.current = actions;

  const setValue = useCallback((v: string) => {
    valueRef.current = v;
    setValueState(v);
  }, []);

  const scheduleResultClear = useCallback(() => {
    if (clearTimerRef.current) clearTimeout(clearTimerRef.current);
    clearTimerRef.current = setTimeout(() => setResult(null), 5_000);
  }, []);

  const runCommand = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setProc(true);
    setResult(null);
    const intent = interpret(trimmed);
    const res    = execute(intent, actionsRef.current);
    setResult(res);
    setProc(false);
    scheduleResultClear();
  }, [scheduleResultClear]);

  const submit = useCallback(() => {
    const text = valueRef.current;
    runCommand(text);
    setValue('');
  }, [runCommand, setValue]);

  // Voice support
  const SpeechRecognitionCtor =
    typeof window !== 'undefined'
      ? (window.SpeechRecognition ?? window.webkitSpeechRecognition)
      : undefined;
  const voiceSupported = !!SpeechRecognitionCtor;

  const startVoice = useCallback(() => {
    if (!SpeechRecognitionCtor || voiceState === 'listening') return;

    const rec = new SpeechRecognitionCtor();
    rec.continuous     = false;
    rec.interimResults = false;
    rec.lang           = 'en-US';

    rec.onresult = (e: SpeechRecognitionEvent) => {
      const transcript = e.results[0]?.[0]?.transcript ?? '';
      if (transcript) {
        setValue(transcript);
        runCommand(transcript);
      }
    };

    rec.onerror = () => {
      setVoice('error');
      setTimeout(() => setVoice('idle'), 2_000);
    };

    rec.onend = () => setVoice('idle');

    recognitionRef.current = rec;
    rec.start();
    setVoice('listening');
  }, [SpeechRecognitionCtor, voiceState, setValue, runCommand]);

  const stopVoice = useCallback(() => {
    recognitionRef.current?.stop();
    setVoice('idle');
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      recognitionRef.current?.abort();
      if (clearTimerRef.current) clearTimeout(clearTimerRef.current);
    };
  }, []);

  return {
    value, setValue, submit, result, isProcessing,
    voiceSupported, voiceState, startVoice, stopVoice,
  };
}
