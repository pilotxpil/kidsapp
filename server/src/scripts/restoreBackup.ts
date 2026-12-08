/**
 * Restore a backup folder (from services/backup.ts, or an older hand-made one with plain `.json`
 * files) into a LOCAL database. Every collection that has a file in the folder is dropped and
 * re-created with its documents and indexes; other collections are left alone.
 *
 *   MONGODB_URI=mongodb://localhost:27017/kidsapp-copy npm run backup:restore -w server -- <folder>
 *
 * Refuses anything but a local MONGODB_URI, like the seed script.
 */
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import mongoose from 'mongoose';

const { EJSON } = mongoose.mongo.BSON;

function readJson(file: string): unknown {
  const raw = fs.readFileSync(file);
  const text = file.endsWith('.gz') ? zlib.gunzipSync(raw).toString('utf8') : raw.toString('utf8');
  return EJSON.parse(text, { relaxed: false });
}

async function main() {
  const folder = process.argv[2];
  if (!folder || !fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) {
    console.error('Usage: MONGODB_URI=mongodb://localhost:27017/<db> npm run backup:restore -w server -- <backup-folder>');
    process.exit(1);
  }
  const uri = process.env.MONGODB_URI || '';
  if (!/^mongodb:\/\/(localhost|127\.0\.0\.1|mongo|mongodb)(:\d+)?\//.test(uri)) {
    console.error('Refusing to restore into a non-local database. Set MONGODB_URI=mongodb://localhost:27017/<db>.');
    process.exit(1);
  }

  await mongoose.connect(uri);
  const db = mongoose.connection.db!;
  const files = fs
    .readdirSync(folder)
    .filter((f) => /\.json(\.gz)?$/.test(f) && !f.includes('.indexes.') && f !== 'last-backup.json')
    .sort();

  for (const file of files) {
    const name = file.replace(/\.json(\.gz)?$/, '');
    const docs = readJson(path.join(folder, file)) as Record<string, unknown>[];
    await db.collection(name).drop().catch(() => undefined);
    const coll = db.collection(name);
    for (let i = 0; i < docs.length; i += 500) {
      await coll.insertMany(docs.slice(i, i + 500), { ordered: false });
    }
    const indexFile = path.join(folder, `${name}.indexes.json`);
    let indexCount = 0;
    if (fs.existsSync(indexFile)) {
      const specs = readJson(indexFile) as Record<string, unknown>[];
      for (const spec of specs) {
        if (spec.name === '_id_') continue;
        const { key, v: _v, ns: _ns, ...options } = spec;
        await coll.createIndex(key as Record<string, 1 | -1>, options);
        indexCount += 1;
      }
    }
    console.log(`${name}: ${docs.length} documents, ${indexCount} indexes`);
  }

  await mongoose.disconnect();
  console.log(`Restored ${files.length} collections from ${folder}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
