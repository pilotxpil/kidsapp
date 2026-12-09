/**
 * Daily database backup, run by the API itself (cron in services/cron.ts) so it needs no extra
 * tooling on the VM. Each run writes one folder under BACKUP_DIR (default ~/kidsquest-backups)
 * named like `2026-12-08T01-30-00-000Z`, holding `<collection>.json.gz` (canonical Extended JSON
 * array) and `<collection>.indexes.json` for every collection. The newest BACKUP_KEEP (14) folders
 * are kept. Restore into a LOCAL database with `npm run backup:restore -w server -- <folder>`;
 * copy the latest one to the Mac with `deploy/vm/pull-backups.sh`. With BACKUP_GCS_BUCKET set, each
 * folder is also copied to Cloud Storage (services/offsiteBackup.ts).
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import { pipeline } from 'stream/promises';
import mongoose from 'mongoose';
import { uploadBackupFolder, type OffsiteStatus } from './offsiteBackup';

const { EJSON } = mongoose.mongo.BSON;

export const BACKUP_DIR = process.env.BACKUP_DIR || path.join(os.homedir(), 'kidsquest-backups');
const KEEP = Math.max(1, Number(process.env.BACKUP_KEEP) || 14);
/** Refuse to start a backup when the disk is nearly full (the VM disk is shared with another app). */
const MIN_FREE_BYTES = 500 * 1024 * 1024;
const STATUS_FILE = 'last-backup.json';
const FOLDER_RE = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z$/;

export interface BackupStatus {
  ok: boolean;
  at: string;
  folder?: string;
  collections?: number;
  documents?: number;
  bytes?: number;
  ms?: number;
  error?: string;
  /** The copy in Cloud Storage (BACKUP_GCS_BUCKET); absent when no bucket is set. */
  offsite?: OffsiteStatus;
}

export interface BackupOverview {
  dir: string;
  last: BackupStatus | null;
  /** Newest first. */
  folders: { name: string; bytes: number }[];
  freeBytes: number | null;
}

let running = false;

function freeBytes(dir: string): number | null {
  try {
    const s = fs.statfsSync(dir);
    return s.bavail * s.bsize;
  } catch {
    return null;
  }
}

function folderBytes(dir: string): number {
  let total = 0;
  for (const f of fs.readdirSync(dir)) total += fs.statSync(path.join(dir, f)).size;
  return total;
}

function listFolders(): string[] {
  if (!fs.existsSync(BACKUP_DIR)) return [];
  return fs
    .readdirSync(BACKUP_DIR)
    .filter((n) => FOLDER_RE.test(n) && fs.statSync(path.join(BACKUP_DIR, n)).isDirectory())
    .sort()
    .reverse();
}

function writeStatus(status: BackupStatus): void {
  try {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    fs.writeFileSync(path.join(BACKUP_DIR, STATUS_FILE), JSON.stringify(status, null, 2));
  } catch (err) {
    console.error('[backup] could not write status', err);
  }
}

export function readBackupStatus(): BackupStatus | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(BACKUP_DIR, STATUS_FILE), 'utf8')) as BackupStatus;
  } catch {
    return null;
  }
}

export function backupOverview(): BackupOverview {
  const folders = listFolders().map((name) => ({ name, bytes: folderBytes(path.join(BACKUP_DIR, name)) }));
  return { dir: BACKUP_DIR, last: readBackupStatus(), folders, freeBytes: fs.existsSync(BACKUP_DIR) ? freeBytes(BACKUP_DIR) : null };
}

async function dumpCollection(db: NonNullable<typeof mongoose.connection.db>, name: string, dir: string): Promise<number> {
  const coll = db.collection(name);
  fs.writeFileSync(path.join(dir, `${name}.indexes.json`), EJSON.stringify(await coll.indexes(), { relaxed: false }));
  let count = 0;
  const cursor = coll.find({}, { batchSize: 200 });
  async function* body() {
    yield '[';
    for await (const doc of cursor) {
      yield (count++ ? ',' : '') + EJSON.stringify(doc, { relaxed: false });
    }
    yield ']';
  }
  await pipeline(body, zlib.createGzip(), fs.createWriteStream(path.join(dir, `${name}.json.gz`)));
  return count;
}

function prune(): void {
  for (const name of listFolders().slice(KEEP)) {
    fs.rmSync(path.join(BACKUP_DIR, name), { recursive: true, force: true });
  }
  for (const name of fs.readdirSync(BACKUP_DIR)) {
    if (name.endsWith('.partial')) fs.rmSync(path.join(BACKUP_DIR, name), { recursive: true, force: true });
  }
}

/** Dump every collection. Never throws: the result (also saved as last-backup.json) says what happened. */
export async function runBackup(): Promise<BackupStatus> {
  if (running) return { ok: false, at: new Date().toISOString(), error: 'גיבוי כבר רץ' };
  running = true;
  const started = Date.now();
  const at = new Date(started);
  const folder = at.toISOString().replace(/[:.]/g, '-');
  const tmp = path.join(BACKUP_DIR, `${folder}.partial`);
  let status: BackupStatus;
  try {
    const db = mongoose.connection.db;
    if (!db || mongoose.connection.readyState !== 1) throw new Error('no database connection');
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const free = freeBytes(BACKUP_DIR);
    if (free !== null && free < MIN_FREE_BYTES) {
      throw new Error(`only ${Math.round(free / 1e6)} MB free on the backup disk`);
    }
    fs.mkdirSync(tmp);
    const names = (await db.listCollections({ type: 'collection' }, { nameOnly: true }).toArray())
      .map((c) => c.name)
      .filter((n) => !n.startsWith('system.'))
      .sort();
    let documents = 0;
    for (const name of names) documents += await dumpCollection(db, name, tmp);
    const final = path.join(BACKUP_DIR, folder);
    fs.renameSync(tmp, final);
    prune();
    status = {
      ok: true,
      at: at.toISOString(),
      folder,
      collections: names.length,
      documents,
      bytes: folderBytes(final),
      ms: Date.now() - started,
    };
    console.log(`[backup] ${folder}: ${names.length} collections, ${documents} documents, ${Math.round((status.bytes ?? 0) / 1024)} KB`);
    status.offsite = await uploadBackupFolder(final, folder);
    if (status.offsite?.ok) console.log(`[backup] copied to gs://${status.offsite.bucket}/${folder}`);
    else if (status.offsite) console.error('[backup] off-site copy failed:', status.offsite.error);
  } catch (err) {
    fs.rmSync(tmp, { recursive: true, force: true });
    status = { ok: false, at: at.toISOString(), error: err instanceof Error ? err.message : String(err), ms: Date.now() - started };
    console.error('[backup] failed:', status.error);
  } finally {
    running = false;
  }
  writeStatus(status);
  return status;
}

/** After a restart, back up soon if the last good backup is older than a day (or missing). */
export function scheduleCatchUpBackup(delayMs = 2 * 60 * 1000): void {
  setTimeout(() => {
    const last = readBackupStatus();
    const lastOk = last?.ok ? Date.parse(last.at) : 0;
    if (Date.now() - lastOk > 24 * 60 * 60 * 1000) void runBackup();
  }, delayMs).unref();
}
