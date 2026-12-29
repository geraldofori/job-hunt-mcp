import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const FORBIDDEN_PATTERNS: Array<{ name: string; regex: RegExp }> = [
  { name: 'personal email', regex: /oforige@gmail\.com/i },
  { name: 'personal phone', regex: /\+49\s*1590\s*7981322|\+233\s*\d/ },
  { name: 'personal LinkedIn ID', regex: /gerald-ofori-86b847169/i },
  { name: 'private API key', regex: /(?:sk-|ghp_|gho_|AKIA)[A-Za-z0-9]{16,}/ },
];

const IGNORE_FILES = new Set(['scripts/check-personal-data.ts']);

function getTrackedFiles(): string[] {
  const out = execSync('git ls-files', { encoding: 'utf8' });
  return out
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function main(): void {
  const files = getTrackedFiles();
  const findings: string[] = [];

  for (const file of files) {
    if (IGNORE_FILES.has(file) || file.endsWith('.ttf') || file.endsWith('.png') || file.endsWith('.pdf')) {
      continue;
    }
    let content: string;
    try {
      content = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    for (const { name, regex } of FORBIDDEN_PATTERNS) {
      if (regex.test(content)) {
        findings.push(`${file}: matched ${name}`);
      }
    }
  }

  if (findings.length > 0) {
    console.error('Personal-data scan failed:\n' + findings.map((f) => `  - ${f}`).join('\n'));
    process.exit(1);
  }
  console.log(`Personal-data scan passed (${files.length} tracked files checked).`);
}

main();
