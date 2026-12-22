// Moves the ID-verification photos sent before November 2026 out of the
// public uploads bucket (uploads/kyc/<user id>/<file>), where anyone with a
// link could open them, into the private kyc-documents bucket
// (<user id>/<file>), which only the owner and verified admins can read.
// Then points kyc_verifications at the private links, the format the site has
// saved since November 2026 (privateStorageObjectUrl in app.js), which the
// admin screens and auto-verify-kyc open through short-lived signed links.
//
// Files move inside Supabase Storage: no photo is downloaded.
// Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, from the environment or
// .env.cloudinary-migration.
//   node scripts/move-kyc-photos-private.mjs           shows what would change
//   node scripts/move-kyc-photos-private.mjs --apply   moves files, updates links
// Safe to run again: it picks up where an earlier run stopped.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const APPLY = process.argv.includes('--apply');
const envFile = resolve(process.cwd(), '.env.cloudinary-migration');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (match && !match[2].startsWith('#') && !process.env[match[1]]) process.env[match[1]] = match[2];
  }
}

const supabaseUrl = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
if (!supabaseUrl || !serviceRoleKey) throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.');

const FROM_BUCKET = 'uploads';
const FROM_PREFIX = 'kyc/';
const TO_BUCKET = 'kyc-documents';
const PUBLIC_LINK = `/storage/v1/object/public/${FROM_BUCKET}/${FROM_PREFIX}`;
const PRIVATE_LINK = `/storage/v1/object/${TO_BUCKET}/`;
const LINK_COLUMNS = ['front_url', 'back_url', 'selfie_url', 'document_front_url', 'document_back_url', 'document_selfie_url'];
const USER_FILE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[^/]+$/i;

async function call(path, { method = 'GET', body, headers = {} } = {}) {
  const response = await fetch(`${supabaseUrl}${path}`, {
    method,
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${path.split('?')[0]} failed (${response.status}): ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

async function listFilesRecursively(bucket, prefix) {
  const files = [];
  for (let offset = 0; ; offset += 1000) {
    const objects = await call(`/storage/v1/object/list/${bucket}`, {
      method: 'POST',
      body: { prefix, limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } },
    });
    for (const object of objects) {
      const name = String(object.name || '');
      if (!name) continue;
      const fullName = name.startsWith(prefix) ? name : `${prefix}${name}`;
      if (object.id) files.push(fullName);
      else files.push(...await listFilesRecursively(bucket, `${fullName.replace(/\/$/, '')}/`));
    }
    if (objects.length < 1000) break;
  }
  return files;
}

const publicFiles = await listFilesRecursively(FROM_BUCKET, FROM_PREFIX);
const privateFiles = new Set(await listFilesRecursively(TO_BUCKET, ''));
const rows = await call(`/rest/v1/kyc_verifications?select=id,${LINK_COLUMNS.join(',')}&limit=10000`);

// 1. Files: uploads/kyc/<user id>/<file> -> kyc-documents/<user id>/<file>.
const problems = [];
const moves = [];
for (const name of publicFiles) {
  const target = name.slice(FROM_PREFIX.length);
  if (!USER_FILE.test(target)) problems.push(`Left ${FROM_BUCKET}/${name}: not in a <user id>/ folder.`);
  else if (privateFiles.has(target)) problems.push(`Left ${FROM_BUCKET}/${name}: ${TO_BUCKET}/${target} already exists.`);
  else moves.push({ from: name, to: target });
}

console.log(`${publicFiles.length} ID photo(s) in the public ${FROM_BUCKET}/${FROM_PREFIX} folder, ${privateFiles.size} already in ${TO_BUCKET}.`);
console.log(`${APPLY ? 'Moving' : 'Would move'} ${moves.length} file(s).`);
let moved = 0;
for (const move of moves) {
  if (!APPLY) { privateFiles.add(move.to); continue; }
  try {
    await call('/storage/v1/object/move', {
      method: 'POST',
      body: { bucketId: FROM_BUCKET, sourceKey: move.from, destinationBucket: TO_BUCKET, destinationKey: move.to },
    });
    privateFiles.add(move.to);
    moved++;
  } catch (error) {
    problems.push(`Could not move ${FROM_BUCKET}/${move.from}: ${error.message}`);
  }
}
if (APPLY) console.log(`Moved ${moved} file(s).`);

// 2. Links: only this project's, and only to files that are now in the private bucket.
const ownOrigin = new URL(supabaseUrl).origin;
let otherProjectLinks = 0;
const updates = [];
for (const row of rows) {
  const patch = {};
  for (const column of LINK_COLUMNS) {
    const value = row[column];
    const at = typeof value === 'string' ? value.indexOf(PUBLIC_LINK) : -1;
    if (at < 0) continue;
    if (value.slice(0, at) !== ownOrigin) { otherProjectLinks++; continue; }
    const rest = value.slice(at + PUBLIC_LINK.length).split(/[?#]/)[0];
    let path;
    try { path = decodeURIComponent(rest); } catch { path = rest; }
    if (privateFiles.has(path)) patch[column] = `${value.slice(0, at)}${PRIVATE_LINK}${rest}`;
    else problems.push(`Left kyc_verifications ${row.id} ${column}: its file ${FROM_BUCKET}/${FROM_PREFIX}${path} was not found or not moved.`);
  }
  if (Object.keys(patch).length) updates.push({ id: row.id, patch });
}
if (otherProjectLinks) {
  problems.push(`Left ${otherProjectLinks} link(s) to ID photos in another Supabase project: this script only moves files within ${ownOrigin}.`);
}

const linkCount = updates.reduce((sum, update) => sum + Object.keys(update.patch).length, 0);
console.log(`${APPLY ? 'Updating' : 'Would update'} ${linkCount} link(s) in ${updates.length} verification record(s).`);
let updated = 0;
for (const update of updates) {
  if (!APPLY) continue;
  try {
    await call(`/rest/v1/kyc_verifications?id=eq.${encodeURIComponent(update.id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: update.patch,
    });
    updated++;
  } catch (error) {
    problems.push(`Could not update kyc_verifications ${update.id}: ${error.message}`);
  }
}
if (APPLY) console.log(`Updated ${updated} record(s).`);

for (const problem of problems) console.log(problem);
if (!APPLY) console.log('Dry run only: nothing was changed. Run again with --apply.');
else if (problems.length) {
  console.log('Some items were left. Run the script again after fixing them; finished items are skipped.');
  process.exitCode = 1;
} else console.log(`Done: every ID photo is in the private ${TO_BUCKET} bucket.`);
