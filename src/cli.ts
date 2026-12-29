#!/usr/bin/env node
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installForClient, type ClientName } from './install.js';
import { resolveWorkspace } from './workspace.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_DIR = resolve(__dirname, '..');

async function main(): Promise<void> {
  const [, , cmd, ...args] = process.argv;
  if (cmd === 'install') {
    const clientIdx = args.indexOf('--client');
    const client = (clientIdx >= 0 ? args[clientIdx + 1] : 'cursor') as ClientName;
    if (client !== 'cursor' && client !== 'opencode') {
      console.error('Usage: job-hunt install --client <cursor|opencode> [--dry-run]');
      process.exit(2);
    }
    const dryRun = args.includes('--dry-run');
    const ws = resolveWorkspace();
    const res = installForClient({
      client,
      repoDir: REPO_DIR,
      jobHuntHome: ws.home,
      dryRun,
    });
    console.log(dryRun ? `Dry run for ${res.configPath}:\n${res.preview}` : `Updated ${res.configPath} (backup: ${res.backupPath ?? 'none'})`);
    return;
  }

  console.log('job-hunt-mcp CLI\n\nCommands:\n  install --client <cursor|opencode> [--dry-run]');
}

void main();
