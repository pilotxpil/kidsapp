/**
 * Copies each backup folder (services/backup.ts) to a Google Cloud Storage bucket, so a copy
 * survives losing the VM and its disk. BACKUP_GCS_BUCKET names the bucket; unset = off.
 *
 * The upload signs in as the Play service account (GOOGLE_PLAY_SA_B64, already on the server;
 * BACKUP_GCS_SA_B64 overrides it), which holds only roles/storage.objectCreator on that bucket:
 * it can add backups but cannot read, overwrite or delete them. The bucket itself deletes objects
 * after 180 days (lifecycle rule). Objects are `<folder>/<file>`, the same layout as on disk, so a
 * downloaded folder restores with `npm run backup:restore` (see deploy/vm/pull-backups.sh --gcs).
 */
import fs from 'fs';
import path from 'path';
import { parseServiceAccountB64, serviceAccountToken } from '../utils/googleServiceAccount';

const SCOPE = 'https://www.googleapis.com/auth/devstorage.read_write';

export interface OffsiteStatus {
  ok: boolean;
  bucket: string;
  files?: number;
  error?: string;
}

/** Uploads every file in `dir` as `<folder>/<file>`. Never throws; undefined when no bucket is set. */
export async function uploadBackupFolder(dir: string, folder: string): Promise<OffsiteStatus | undefined> {
  const bucket = process.env.BACKUP_GCS_BUCKET?.trim();
  if (!bucket) return undefined;
  try {
    const acct = parseServiceAccountB64(
      process.env.BACKUP_GCS_SA_B64 || process.env.GOOGLE_PLAY_SA_B64,
      process.env.BACKUP_GCS_SA_B64 ? 'BACKUP_GCS_SA_B64' : 'GOOGLE_PLAY_SA_B64'
    );
    if (!acct) throw new Error('no service account for the backup bucket');
    const token = await serviceAccountToken(acct, SCOPE);
    const files = fs.readdirSync(dir).sort();
    for (const file of files) {
      // ifGenerationMatch=0: create only. 412 means this file is already there (a retried upload).
      const url =
        `https://storage.googleapis.com/upload/storage/v1/b/${encodeURIComponent(bucket)}/o` +
        `?uploadType=media&ifGenerationMatch=0&name=${encodeURIComponent(`${folder}/${file}`)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': file.endsWith('.gz') ? 'application/gzip' : 'application/json',
        },
        body: new Uint8Array(fs.readFileSync(path.join(dir, file))),
      });
      if (!res.ok && res.status !== 412) {
        throw new Error(`${file}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
      }
    }
    return { ok: true, bucket, files: files.length };
  } catch (err) {
    return { ok: false, bucket, error: err instanceof Error ? err.message : String(err) };
  }
}
