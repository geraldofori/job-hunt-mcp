import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';

export interface WorkspacePaths {
  home: string;
  implementationDir: string;
  dataDir: string;
  variantsDir: string;
  applicationsDir: string;
  coverLettersDir: string;
  storiesDir: string;
  snapshotsDir: string;
  profileEn: string;
  profileDe: string;
  mainVariantEn: string;
  mainVariantDe: string;
  taxonomy: string;
  mainPdfEn: string;
  mainPdfDe: string;
}

export function resolveWorkspace(overrideHome?: string): WorkspacePaths {
  const rawHome = overrideHome || process.env.JOB_HUNT_HOME || join(homedir(), 'Documents', 'CVs');
  const home = resolve(rawHome);
  const implCandidate = join(home, 'implementation');
  const implementationDir = existsSync(join(implCandidate, 'data')) ? implCandidate : home;
  const dataDir = join(implementationDir, 'data');
  const variantsDir = join(dataDir, 'variants');

  return {
    home,
    implementationDir,
    dataDir,
    variantsDir,
    applicationsDir: join(implementationDir, 'applications'),
    coverLettersDir: join(home, 'cover_letters'),
    storiesDir: join(dataDir, 'stories'),
    snapshotsDir: join(dataDir, 'snapshots'),
    profileEn: join(dataDir, 'profile.json'),
    profileDe: join(dataDir, 'profile.de.json'),
    mainVariantEn: join(variantsDir, 'main.json'),
    mainVariantDe: join(variantsDir, 'main-de.json'),
    taxonomy: join(dataDir, 'skills_taxonomy.json'),
    mainPdfEn: join(home, 'Gerald_Ofori_CV.pdf'),
    mainPdfDe: join(home, 'Gerald_Ofori_Lebenslauf.pdf'),
  };
}

export function loadJson<T = unknown>(filePath: string): T {
  return JSON.parse(readFileSync(filePath, 'utf8')) as T;
}

export function dumpJson(filePath: string, data: unknown): void {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'item';
}

export function fileToken(text: string): string {
  const cleaned = text.replace(/[^A-Za-z0-9]+/g, '');
  if (!cleaned) return 'Role';
  return cleaned === cleaned.toLowerCase()
    ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
    : cleaned;
}

export function companyToken(company: string): string {
  const words = company
    .trim()
    .split(/\s+/)
    .map((w) => w.replace(/[^A-Za-z0-9]+/g, ''))
    .filter(Boolean);
  if (words.length === 0) return 'Company';
  if (words.length > 1 && words[0].toLowerCase() === 'the') {
    return fileToken(words[1]);
  }
  return fileToken(words[0]);
}

export function tailoredPdfName(
  company: string,
  baseName: string,
  nameOverride?: string,
  language: 'en' | 'de' = 'en',
): string {
  const token = nameOverride ? fileToken(nameOverride) : companyToken(company);
  const stem = baseName.replace(/\.pdf$/i, '');
  const localizedStem = language === 'de' ? stem.replace(/_CV$/, '_Lebenslauf') : stem;
  return `${localizedStem}_${token}.pdf`;
}
