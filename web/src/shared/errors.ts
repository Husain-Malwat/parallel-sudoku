/**
 * Error handling: technical details are logged for developers, users get a
 * short friendly message.
 *
 * This is a static site with no backend, so "logging" means: the browser
 * console (grouped, with stack + context), an in-memory ring buffer that the UI
 * can copy for bug reports, and an optional reporter hook. The hook is off by
 * default because photos and puzzles must never leave the device.
 */
export type ErrorCode =
  | 'bad-file'
  | 'too-large'
  | 'heic'
  | 'engine-load'
  | 'engine-error'
  | 'worker-crash'
  | 'timeout'
  | 'cancelled'
  | 'malformed-result'
  | 'unknown';

export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    /** Safe, friendly text for the UI. */
    readonly userMessage: string,
    options?: { cause?: unknown },
  ) {
    super(userMessage, options);
    this.name = 'AppError';
  }
}

export interface LogEntry {
  time: string;
  scope: string;
  code: ErrorCode;
  message: string;
  stack?: string;
  context?: Record<string, unknown>;
}

const MAX_ENTRIES = 50;
const entries: LogEntry[] = [];
let reporter: ((e: LogEntry) => void) | null = null;

/** Plug in a remote error reporter (only send technical data, never images/puzzles). */
export function setErrorReporter(fn: ((e: LogEntry) => void) | null) {
  reporter = fn;
}

export function codeOf(err: unknown): ErrorCode {
  return err instanceof AppError ? err.code : 'unknown';
}

/** Full technical description, following the `cause` chain. */
export function describe(err: unknown): string {
  const parts: string[] = [];
  let e: unknown = err;
  for (let depth = 0; e && depth < 5; depth++) {
    parts.push(e instanceof Error ? `${e.name}: ${e.message}` : String(e));
    e = e instanceof Error ? e.cause : undefined;
  }
  return parts.join('  ←  ');
}

export function logError(scope: string, err: unknown, context?: Record<string, unknown>): LogEntry {
  const entry: LogEntry = {
    time: new Date().toISOString(),
    scope,
    code: codeOf(err),
    message: describe(err),
    stack: err instanceof Error ? err.stack : undefined,
    context,
  };
  entries.push(entry);
  if (entries.length > MAX_ENTRIES) entries.shift();
  console.groupCollapsed(`%c[sudoku:${scope}] ${entry.code}`, 'color:#c92a2a', entry.message);
  console.error(err);
  if (context) console.info('context', context);
  console.groupEnd();
  try {
    reporter?.(entry);
  } catch {
    /* a broken reporter must never break the app */
  }
  return entry;
}

export const recentErrors = (): readonly LogEntry[] => entries;

/** Friendly text for any error (AppError message or a generic fallback). */
export function userMessage(err: unknown, fallback: string): string {
  return err instanceof AppError ? err.userMessage : fallback;
}
