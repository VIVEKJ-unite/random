/**
 * SynchroPlan Command Interpreter
 *
 * Converts raw user text into a typed CommandIntent using deterministic
 * pattern matching. Zero external dependencies, zero API calls.
 *
 * Extension point: if no local pattern matches, the intent falls through to
 * IntentType.UNKNOWN. A future LLM adapter can intercept UNKNOWN intents and
 * return a richer result without changing any other part of the system.
 *
 * Architecture:
 *   raw text → normalise → match patterns → CommandIntent
 */

// ─── Intent types ─────────────────────────────────────────────────────────────

export type IntentType =
  | 'SHOW_NEXT_EVENT'
  | 'SHOW_SCHEDULE'
  | 'TRACK_EVENT'
  | 'FLY_TO_EVENT'
  | 'SHOW_ROUTE'
  | 'SHOW_PLACES'
  | 'SHOW_CONFLICTS'
  | 'TOGGLE_LAYER'
  | 'RESET_MAP'
  | 'OVERVIEW'
  | 'UNKNOWN';

export interface CommandIntent {
  type: IntentType;
  /** Extracted entity name / keyword from the input, if any */
  subject?: string;
  /** Time filter extracted from input, e.g. "before 6 PM" */
  timeFilter?: { before?: string; after?: string };
  /** Layer id for TOGGLE_LAYER intents */
  layerId?: string;
  /** Original normalised text — passed to LLM adapter on UNKNOWN */
  raw: string;
}

// ─── Normalisation ────────────────────────────────────────────────────────────

function normalise(input: string): string {
  return input
    .toLowerCase()
    .replace(/['']/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

// ─── Time filter extraction ───────────────────────────────────────────────────

function extractTimeFilter(text: string): CommandIntent['timeFilter'] | undefined {
  const beforeMatch = text.match(/before\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/i);
  const afterMatch  = text.match(/after\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/i);
  if (!beforeMatch && !afterMatch) return undefined;
  return {
    before: beforeMatch?.[1],
    after:  afterMatch?.[1],
  };
}

// ─── Subject extraction ───────────────────────────────────────────────────────

function extractSubject(text: string): string | undefined {
  const patterns = [
    /(?:go to|fly to|navigate to|take me to)\s+(?:my\s+)?(.+)/,
    /(?:track|follow)\s+(?:my\s+)?(.+)/,
    /show\s+(?:me\s+)?(?:my\s+)?(.+)/,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m?.[1]) return m[1].trim();
  }
  return undefined;
}

// ─── Pattern rules ────────────────────────────────────────────────────────────

interface Rule {
  patterns: RegExp[];
  intent: IntentType;
  layerId?: string;
}

const RULES: Rule[] = [
  {
    patterns: [
      /next\s+(meeting|event|appointment|task)/,
      /what('s| is)\s+(my\s+)?next/,
      /show\s+(my\s+)?next/,
      /upcoming\s+(event|meeting|appointment)/,
    ],
    intent: 'SHOW_NEXT_EVENT',
  },
  {
    patterns: [
      /today'?s?\s+schedule/,
      /show\s+(my\s+)?schedule/,
      /show\s+(all\s+)?events/,
      /what('s| is)\s+on\s+today/,
      /my\s+day/,
      /everything\s+(today|before|after)/,
    ],
    intent: 'SHOW_SCHEDULE',
  },
  {
    patterns: [
      /track\s+(my\s+)?(next|event|meeting|appointment)/,
      /follow\s+(my\s+)?(next|event|meeting)/,
      /start\s+tracking/,
    ],
    intent: 'TRACK_EVENT',
  },
  {
    patterns: [
      /(?:go|fly|navigate|take me)\s+to\s+(my\s+)?(next|meeting|event|appointment)/,
      /zoom\s+(?:in\s+)?to\s+(my\s+)?(next|meeting|event)/,
      /focus\s+(?:on\s+)?(my\s+)?(next|meeting|event)/,
    ],
    intent: 'FLY_TO_EVENT',
  },
  {
    patterns: [
      /show\s+(my\s+)?route/,
      /show\s+(the\s+)?directions/,
      /display\s+(my\s+)?route/,
      /how\s+do\s+i\s+get/,
    ],
    intent: 'SHOW_ROUTE',
  },
  {
    patterns: [
      /nearby\s+places/,
      /show\s+(nearby|places|restaurants|hotels)/,
      /what('s| is)\s+nearby/,
      /places\s+near/,
    ],
    intent: 'SHOW_PLACES',
  },
  {
    patterns: [
      /show\s+(my\s+)?conflicts/,
      /any\s+conflicts/,
      /schedule\s+conflicts/,
      /overlapping\s+events/,
      /conflicts\s+today/,
    ],
    intent: 'SHOW_CONFLICTS',
  },
  {
    patterns: [/toggle\s+schedule/, /hide\s+schedule/, /show\s+schedule\s+layer/],
    intent: 'TOGGLE_LAYER',
    layerId: 'schedule',
  },
  {
    patterns: [/toggle\s+routes?/, /hide\s+routes?/, /show\s+routes?\s+layer/],
    intent: 'TOGGLE_LAYER',
    layerId: 'routes',
  },
  {
    patterns: [/my\s+location/, /show\s+(my\s+)?location/, /where\s+am\s+i/],
    intent: 'TOGGLE_LAYER',
    layerId: 'userLocation',
  },
  {
    patterns: [
      /overview/,
      /zoom\s+out/,
      /show\s+everything/,
      /fit\s+(all|map)/,
      /see\s+all/,
    ],
    intent: 'OVERVIEW',
  },
  {
    patterns: [
      /reset\s+(map|camera|view)/,
      /go\s+home/,
      /home\s+view/,
      /default\s+view/,
    ],
    intent: 'RESET_MAP',
  },
];

// ─── Public API ───────────────────────────────────────────────────────────────

export function interpret(input: string): CommandIntent {
  const raw = normalise(input);

  for (const rule of RULES) {
    if (rule.patterns.some(p => p.test(raw))) {
      return {
        type:       rule.intent,
        subject:    extractSubject(raw),
        timeFilter: extractTimeFilter(raw),
        layerId:    rule.layerId,
        raw,
      };
    }
  }

  return {
    type:       'UNKNOWN',
    subject:    extractSubject(raw),
    timeFilter: extractTimeFilter(raw),
    raw,
  };
}
