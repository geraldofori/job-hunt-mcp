import type { Profile, Variant } from './model.js';
import { matchTerm, Taxonomy } from '../checks/ats.js';

export interface EvidenceResult {
  term: string;
  found: boolean;
  inMainRunningText: boolean;
  skills: string[];
  bullets: string[];
  projects: string[];
  summaries: string[];
  education: string[];
  certifications: string[];
  employmentYears: number;
}

function monthIndex(value: string, today: Date): number {
  const lower = value.trim().toLowerCase();
  if (lower === 'present' || lower === 'heute') {
    return today.getFullYear() * 12 + today.getMonth();
  }
  const m = value.match(/^(\d{2})\/(\d{4})$/);
  if (!m) return today.getFullYear() * 12 + today.getMonth();
  return Number(m[2]) * 12 + (Number(m[1]) - 1);
}

function unionMonths(spans: Array<[number, number]>): number {
  if (spans.length === 0) return 0;
  const sorted = [...spans].sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [sorted[0]];
  for (const [start, end] of sorted.slice(1)) {
    const last = merged[merged.length - 1];
    if (start <= last[1] + 1) {
      last[1] = Math.max(last[1], end);
    } else {
      merged.push([start, end]);
    }
  }
  return merged.reduce((sum, [s, e]) => sum + Math.max(0, e - s + 1), 0);
}

export function totalExperienceYears(profile: Profile, today = new Date()): number {
  const spans: Array<[number, number]> = profile.experience.map((job) => [
    monthIndex(job.start, today),
    monthIndex(job.end, today),
  ]);
  return Math.round((unionMonths(spans) / 12) * 10) / 10;
}

export function lookupEvidence(
  profile: Profile,
  term: string,
  taxonomy?: Taxonomy,
  mainVariant?: Variant,
  today = new Date(),
): EvidenceResult {
  const aliases = taxonomy ? taxonomy.aliasesFor(term) : [];
  const cs = taxonomy ? taxonomy.caseSensitive(term) : false;
  const hits = (text: string) => matchTerm(text, term, aliases, cs).status !== 'missing';

  const mainBullets = new Set<string>();
  const mainProjects = new Set<string>();
  if (mainVariant) {
    for (const exp of mainVariant.experience ?? []) {
      if (Array.isArray(exp.bullets)) exp.bullets.forEach((b) => mainBullets.add(b));
    }
    for (const proj of mainVariant.projects ?? []) {
      mainProjects.add(proj.id);
    }
  }

  const skills: string[] = [];
  for (const cat of profile.skills.categories) {
    for (const s of [...cat.items, ...(cat.extra ?? []).map((e) => e.name)]) {
      if (hits(s)) skills.push(`${cat.id}:${s}`);
    }
  }

  const bullets: string[] = [];
  const spans: Array<[number, number]> = [];
  let inMainRunningText = false;
  for (const job of profile.experience) {
    let jobMatched = hits(job.stack) || hits(job.title);
    for (const b of job.bullets) {
      if (hits(b.text)) {
        bullets.push(b.id);
        jobMatched = true;
        if (mainBullets.has(b.id)) inMainRunningText = true;
      }
    }
    if (jobMatched) {
      spans.push([monthIndex(job.start, today), monthIndex(job.end, today)]);
    }
  }

  const projects: string[] = [];
  for (const p of profile.projects) {
    if (hits(p.name) || hits(p.description) || p.stack.some(hits)) {
      projects.push(p.id);
      if (mainProjects.has(p.id)) inMainRunningText = true;
    }
  }

  const summaries: string[] = [];
  for (const [k, v] of Object.entries(profile.summaries)) {
    if (hits(v)) {
      summaries.push(k);
      if (k === 'default') inMainRunningText = true;
    }
  }

  const education: string[] = [];
  for (const edu of profile.education) {
    if (hits(edu.degree) || (edu.coursework ?? []).some(hits)) {
      education.push(edu.id);
    }
  }

  const certifications = profile.certifications.filter(hits);
  const found =
    skills.length > 0 ||
    bullets.length > 0 ||
    projects.length > 0 ||
    summaries.length > 0 ||
    education.length > 0 ||
    certifications.length > 0;

  return {
    term,
    found,
    inMainRunningText,
    skills,
    bullets,
    projects,
    summaries,
    education,
    certifications,
    employmentYears: Math.round((unionMonths(spans) / 12) * 10) / 10,
  };
}
