import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { WorkspacePaths } from '../workspace.js';

export function createSnapshot(ws: WorkspacePaths): string {
  mkdirSync(ws.snapshotsDir, { recursive: true });
  const id = new Date().toISOString().replace(/[:.]/g, '-');
  const dir = join(ws.snapshotsDir, id);
  mkdirSync(dir, { recursive: true });
  const files: Array<[string, string]> = [
    [ws.profileEn, 'profile.json'],
    [ws.profileDe, 'profile.de.json'],
    [ws.mainVariantEn, 'main.json'],
    [ws.mainVariantDe, 'main-de.json'],
  ];
  for (const [src, name] of files) {
    if (existsSync(src)) copyFileSync(src, join(dir, name));
  }
  return id;
}

export function restoreLatestSnapshot(ws: WorkspacePaths, snapshotId?: string): string {
  if (!existsSync(ws.snapshotsDir)) {
    throw new Error('No snapshots found to restore.');
  }
  const dirs = readdirSync(ws.snapshotsDir).sort();
  if (dirs.length === 0) throw new Error('No snapshots found to restore.');
  const target = snapshotId ?? dirs[dirs.length - 1];
  const dir = join(ws.snapshotsDir, target);
  if (!existsSync(dir)) throw new Error(`Snapshot '${target}' not found.`);

  const files: Array<[string, string]> = [
    ['profile.json', ws.profileEn],
    ['profile.de.json', ws.profileDe],
    ['main.json', ws.mainVariantEn],
    ['main-de.json', ws.mainVariantDe],
  ];
  for (const [name, dest] of files) {
    const src = join(dir, name);
    if (existsSync(src)) copyFileSync(src, dest);
  }
  return target;
}
