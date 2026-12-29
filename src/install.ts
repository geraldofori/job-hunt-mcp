import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';

export type ClientName = 'cursor' | 'opencode';

export interface InstallOptions {
  client: ClientName;
  repoDir: string;
  jobHuntHome: string;
  dryRun?: boolean;
  configPathOverride?: string;
}

export function defaultConfigPath(client: ClientName): string {
  if (client === 'cursor') return join(homedir(), '.cursor', 'mcp.json');
  return join(homedir(), '.config', 'opencode', 'opencode.json');
}

export function installForClient(opts: InstallOptions): { configPath: string; backupPath?: string; preview: string } {
  const configPath = opts.configPathOverride ?? defaultConfigPath(opts.client);
  const serverEntry = resolve(opts.repoDir, 'src', 'server.ts');

  const current = existsSync(configPath)
    ? (JSON.parse(readFileSync(configPath, 'utf8')) as Record<string, unknown>)
    : {};

  if (opts.client === 'cursor') {
    const mcpServers = ((current.mcpServers as Record<string, unknown>) ?? {});
    mcpServers['job-hunt-mcp'] = {
      command: 'npx',
      args: ['tsx', serverEntry],
      env: { JOB_HUNT_HOME: opts.jobHuntHome },
    };
    current.mcpServers = mcpServers;
  } else {
    const mcp = ((current.mcp as Record<string, unknown>) ?? {});
    const entry = {
      type: 'local',
      command: ['npx', 'tsx', serverEntry],
      environment: { JOB_HUNT_HOME: opts.jobHuntHome },
    };
    // Support both OpenCode v2 (mcp.servers.<name>) and v1 (mcp.<name>)
    if (mcp.servers && typeof mcp.servers === 'object') {
      (mcp.servers as Record<string, unknown>)['job-hunt-mcp'] = entry;
    } else {
      mcp['job-hunt-mcp'] = { ...entry, enabled: true };
    }
    current.mcp = mcp;
  }

  const preview = JSON.stringify(current, null, 2) + '\n';
  if (opts.dryRun) {
    return { configPath, preview };
  }

  mkdirSync(dirname(configPath), { recursive: true });
  let backupPath: string | undefined;
  if (existsSync(configPath)) {
    backupPath = `${configPath}.bak.${Date.now()}`;
    copyFileSync(configPath, backupPath);
  }
  writeFileSync(configPath, preview, 'utf8');
  return { configPath, backupPath, preview };
}
