/**
 * Keeps the latest server errors and warnings in memory so the admin console can show them
 * without SSH-ing into the VM (pm2 logs stay the full record). Cleared on every restart.
 */
import util from 'util';

export type ServerLogEntry = {
  level: 'error' | 'warn';
  msg: string;
  /** First and latest time this exact message was logged in a row. */
  at: string;
  lastAt: string;
  count: number;
};

const MAX_ENTRIES = 300;
const MAX_MESSAGE = 4000;
const entries: ServerLogEntry[] = [];
let installed = false;

export const serverStartedAt = new Date();

/** Expected, harmless warnings that would otherwise bury real problems. */
function ignored(msg: string): boolean {
  return msg.startsWith('[push] no tokens for users');
}

function record(level: ServerLogEntry['level'], args: unknown[]) {
  const msg = util.format(...args).slice(0, MAX_MESSAGE);
  if (ignored(msg)) return;
  const now = new Date().toISOString();
  const last = entries[entries.length - 1];
  if (last && last.level === level && last.msg === msg) {
    last.count += 1;
    last.lastAt = now;
    return;
  }
  entries.push({ level, msg, at: now, lastAt: now, count: 1 });
  if (entries.length > MAX_ENTRIES) entries.shift();
}

/** Mirrors console.error / console.warn into the buffer. Safe to call more than once. */
export function installServerLog(): void {
  if (installed) return;
  installed = true;
  for (const level of ['error', 'warn'] as const) {
    const original = console[level].bind(console);
    console[level] = (...args: unknown[]) => {
      original(...args);
      try {
        record(level, args);
      } catch {
        // never let logging break a request
      }
    };
  }
}

/** Newest first. */
export function recentServerLogs(): ServerLogEntry[] {
  return entries.slice().reverse();
}

export function countServerErrorsSince(since: Date): number {
  const iso = since.toISOString();
  return entries.filter((e) => e.level === 'error' && e.lastAt >= iso).length;
}

export function clearServerLogs(): void {
  entries.length = 0;
}
