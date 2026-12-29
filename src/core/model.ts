import type { Language } from '../render/locales.js';

export const DEFAULT_SECTIONS = [
  'profile',
  'experience',
  'skills',
  'projects',
  'education',
  'certifications',
  'languages',
] as const;

export const MAX_PROJECTS_WARN = 3;

export class CVError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CVError';
  }
}

export interface ProfileLink {
  id: string;
  label: string;
  url: string;
}

export interface ProfileBullet {
  id: string;
  text: string;
  tags: string[];
  note?: string;
}

export interface ProfileExperience {
  id: string;
  title: string;
  company: string;
  location: string;
  start: string;
  end: string;
  stack: string;
  meta?: string[];
  evidence?: string;
  bullets: ProfileBullet[];
}

export interface ProfileSkillExtra {
  name: string;
  evidence: string;
}

export interface ProfileSkillCategory {
  id: string;
  label: string;
  items: string[];
  extra?: ProfileSkillExtra[];
}

export interface ProfileProject {
  id: string;
  name: string;
  description: string;
  stack: string[];
  url: string;
  live_url?: string;
  tags: string[];
  confidence: 'reviewed' | 'readme-and-dependencies' | 'description-only';
  verified?: string;
  cautions?: string;
  note?: string;
}

export interface ProfileEducation {
  id: string;
  degree: string;
  institution: string;
  location: string;
  start: string;
  end: string;
  coursework?: string[];
}

export interface SpokenLanguage {
  language: string;
  level: string;
}

export interface Profile {
  schema_version?: number;
  last_reviewed?: string;
  basics: {
    name: string;
    default_title: string;
    phone: string;
    email: string;
    location: string;
    links: ProfileLink[];
  };
  summaries: Record<string, string>;
  experience: ProfileExperience[];
  skills: {
    categories: ProfileSkillCategory[];
  };
  projects: ProfileProject[];
  projects_not_cataloged?: string[];
  education: ProfileEducation[];
  certifications: string[];
  spoken_languages: SpokenLanguage[];
}

export interface VariantExperienceEntry {
  id: string;
  title?: string;
  stack?: string;
  bullets?: 'all' | string[];
  bullet_text?: Record<string, string>;
}

export interface VariantSkillEntry {
  category: string;
  label?: string;
  items?: 'all' | string[];
}

export interface VariantProjectEntry {
  id: string;
  name?: string;
  description?: string;
  stack?: string[];
}

export interface Variant {
  id?: string;
  language?: Language;
  title?: string;
  summary?: string | { text: string };
  sections?: string[];
  experience?: VariantExperienceEntry[];
  skills?: VariantSkillEntry[];
  projects?: VariantProjectEntry[];
  education?: 'all' | string[];
  certifications?: 'all' | string[];
  languages?: 'all' | string[];
  options?: {
    closingPlaceDate?: boolean;
    availabilityLine?: string;
  };
}

export interface ResolvedCV {
  variant_id: string;
  language: Language;
  name: string;
  title: string;
  phone: string;
  email: string;
  location: string;
  links: ProfileLink[];
  sections: string[];
  summary: string;
  experience: Array<{
    id: string;
    header: string;
    dates: string;
    meta_line: string;
    bullets: Array<{ id: string; text: string; reworded: boolean }>;
  }>;
  skills: Array<{ id: string; label: string; items: string[] }>;
  projects: Array<{
    id: string;
    name: string;
    description: string;
    stack: string[];
    reworded: boolean;
  }>;
  education: Array<{
    id: string;
    header: string;
    dates: string;
    coursework: string;
  }>;
  certifications: string[];
  languages: Array<{ label: string; value: string }>;
  options?: Variant['options'];
  warnings: string[];
}

function indexById<T extends { id: string }>(items: T[]): Map<string, T> {
  return new Map(items.map((item) => [item.id, item]));
}

function pick(selection: unknown, available: string[], what: string): string[] {
  if (selection === undefined || selection === null || selection === 'all') {
    return [...available];
  }
  if (!Array.isArray(selection)) {
    throw new CVError(`${what}: expected "all" or a list, got ${JSON.stringify(selection)}`);
  }
  const unknown = selection.filter((s) => !available.includes(s));
  if (unknown.length > 0) {
    throw new CVError(`${what}: not in profile.json: ${JSON.stringify(unknown)}. Available: ${JSON.stringify(available)}`);
  }
  return [...selection];
}

function dateSpan(entry: { start: string; end: string }): string {
  return `${entry.start} – ${entry.end}`;
}

export function resolveCV(profile: Profile, variant: Variant): ResolvedCV {
  const basics = profile.basics;
  const warnings: string[] = [];

  const sections = variant.sections ?? [...DEFAULT_SECTIONS];
  const badSections = sections.filter((s) => !(DEFAULT_SECTIONS as readonly string[]).includes(s));
  if (badSections.length > 0) {
    throw new CVError(`sections: unknown ${JSON.stringify(badSections)}. Allowed: ${JSON.stringify(DEFAULT_SECTIONS)}`);
  }

  const summaryRef = variant.summary ?? 'default';
  let summary: string;
  if (typeof summaryRef === 'object' && summaryRef !== null && 'text' in summaryRef) {
    summary = summaryRef.text;
  } else if (typeof summaryRef === 'string') {
    if (!(summaryRef in profile.summaries)) {
      throw new CVError(`summary: '${summaryRef}' not in profile.summaries`);
    }
    summary = profile.summaries[summaryRef];
  } else {
    throw new CVError(`summary: invalid summary specification`);
  }

  // Experience
  const jobs = indexById(profile.experience);
  const experience: ResolvedCV['experience'] = [];
  for (const entry of variant.experience ?? []) {
    const job = jobs.get(entry.id);
    if (!job) {
      throw new CVError(`experience: '${entry.id}' not in profile. Available: ${JSON.stringify([...jobs.keys()])}`);
    }
    const bulletPool = indexById(job.bullets);
    const allIds = job.bullets.map((b) => b.id);
    const defaultIds = job.bullets.filter((b) => !('note' in b && b.note)).map((b) => b.id);
    const selection = entry.bullets ?? 'all';
    const ids = selection === 'all' ? defaultIds : pick(selection, allIds, `experience.${entry.id}.bullets`);
    const overrides = entry.bullet_text ?? {};
    for (const oid of Object.keys(overrides)) {
      if (!bulletPool.has(oid)) {
        throw new CVError(`experience.${entry.id}.bullet_text: unknown bullet '${oid}'`);
      }
    }
    const bullets = ids.map((bid) => ({
      id: bid,
      text: overrides[bid] ?? bulletPool.get(bid)!.text,
      reworded: bid in overrides,
    }));
    const title = entry.title ?? job.title;
    const stack = entry.stack ?? job.stack;
    const meta = [stack, ...(job.meta ?? [])].join('  |  ');
    experience.push({
      id: entry.id,
      header: `${title} — ${job.company}, ${job.location}`,
      dates: dateSpan(job),
      meta_line: meta,
      bullets,
    });
  }

  // Skills
  const categories = indexById(profile.skills.categories);
  const skills: ResolvedCV['skills'] = [];
  for (const entry of variant.skills ?? []) {
    const cat = categories.get(entry.category);
    if (!cat) {
      throw new CVError(`skills: category '${entry.category}' not in profile. Available: ${JSON.stringify([...categories.keys()])}`);
    }
    const allowed = [...cat.items, ...(cat.extra ?? []).map((e) => e.name)];
    const selection = entry.items ?? 'all';
    let items: string[];
    if (selection === 'all') {
      items = [...cat.items];
    } else {
      const unknown = selection.filter((i) => !allowed.includes(i));
      if (unknown.length > 0) {
        throw new CVError(
          `skills.${entry.category}: not in profile.json: ${JSON.stringify(unknown)}. Add them to the profile (with evidence) first. Allowed: ${JSON.stringify(allowed)}`,
        );
      }
      items = [...selection];
    }
    if (items.length === 0) continue;
    skills.push({ id: entry.category, label: entry.label ?? cat.label, items });
  }

  // Projects
  const projectPool = indexById(profile.projects);
  const projects: ResolvedCV['projects'] = [];
  for (const entry of variant.projects ?? []) {
    const project = projectPool.get(entry.id);
    if (!project) {
      throw new CVError(`projects: '${entry.id}' not in profile. Available: ${JSON.stringify([...projectPool.keys()])}`);
    }
    if (project.confidence === 'description-only') {
      warnings.push(`project '${entry.id}' was cataloged from its GitHub description only. Read the code before using it.`);
    }
    if (project.cautions) {
      warnings.push(`project '${entry.id}': ${project.cautions}`);
    }
    projects.push({
      id: entry.id,
      name: entry.name ?? project.name,
      description: entry.description ?? project.description,
      stack: entry.stack ?? project.stack,
      reworded: 'description' in entry || 'stack' in entry,
    });
  }
  if (projects.length > MAX_PROJECTS_WARN) {
    warnings.push(`${projects.length} projects listed; more than ${MAX_PROJECTS_WARN} dilutes the CV.`);
  }

  // Education
  const eduPool = indexById(profile.education);
  const education = pick(variant.education ?? 'all', [...eduPool.keys()], 'education').map((eid) => {
    const edu = eduPool.get(eid)!;
    return {
      id: eid,
      header: `${edu.degree} — ${edu.institution}, ${edu.location}`,
      dates: dateSpan(edu),
      coursework: (edu.coursework ?? []).join(', '),
    };
  });

  // Certifications
  const certs =
    variant.certifications && variant.certifications !== 'all'
      ? pick(variant.certifications, profile.certifications, 'certifications')
      : [...profile.certifications];

  // Languages
  const langs = profile.spoken_languages.map((l) => ({ label: l.language, value: l.level }));

  return {
    variant_id: variant.id ?? 'unnamed',
    language: variant.language ?? 'en',
    name: basics.name,
    title: variant.title ?? basics.default_title,
    phone: basics.phone,
    email: basics.email,
    location: basics.location,
    links: basics.links,
    sections,
    summary,
    experience,
    skills,
    projects,
    education,
    certifications: certs,
    languages: langs,
    options: variant.options,
    warnings,
  };
}

export function diffCV(base: ResolvedCV, other: ResolvedCV): string[] {
  const out: string[] = [];
  if (base.title !== other.title) out.push(`Role line: '${base.title}' -> '${other.title}'`);
  if (base.summary !== other.summary) {
    out.push('Profile text changed:');
    out.push(`  now: ${other.summary}`);
  }
  if (JSON.stringify(base.sections) !== JSON.stringify(other.sections)) {
    out.push(`Section order: ${JSON.stringify(other.sections)}`);
  }

  const baseJobs = new Map(base.experience.map((j) => [j.id, j]));
  for (const job of other.experience) {
    const old = baseJobs.get(job.id);
    if (!old) {
      out.push(`Experience '${job.id}' added`);
      continue;
    }
    if (old.header !== job.header) out.push(`[${job.id}] job title line: '${old.header}' -> '${job.header}'`);
    if (old.meta_line !== job.meta_line) out.push(`[${job.id}] stack line: '${old.meta_line}' -> '${job.meta_line}'`);
    const oldIds = old.bullets.map((b) => b.id);
    const newIds = job.bullets.map((b) => b.id);
    const added = newIds.filter((i) => !oldIds.includes(i));
    const removed = oldIds.filter((i) => !newIds.includes(i));
    const reworded = job.bullets.filter((b) => b.reworded).map((b) => b.id);
    if (added.length) out.push(`[${job.id}] bullets added: ${JSON.stringify(added)}`);
    if (removed.length) out.push(`[${job.id}] bullets removed: ${JSON.stringify(removed)}`);
    if (reworded.length) out.push(`[${job.id}] bullets reworded: ${JSON.stringify(reworded)}`);
    const keptOld = oldIds.filter((i) => newIds.includes(i));
    const keptNew = newIds.filter((i) => oldIds.includes(i));
    if (JSON.stringify(keptOld) !== JSON.stringify(keptNew)) out.push(`[${job.id}] bullets reordered`);
  }
  for (const jid of baseJobs.keys()) {
    if (!other.experience.some((j) => j.id === jid)) out.push(`Experience '${jid}' removed`);
  }

  const baseSk = new Map(base.skills.map((s) => [s.id, s.items]));
  for (const sk of other.skills) {
    const oldItems = baseSk.get(sk.id) ?? [];
    if (JSON.stringify(oldItems) !== JSON.stringify(sk.items)) {
      const added = sk.items.filter((i) => !oldItems.includes(i));
      const removed = oldItems.filter((i) => !sk.items.includes(i));
      const moved = added.length === 0 && removed.length === 0 ? 'reordered' : '';
      out.push(`[skills.${sk.id}] added=${JSON.stringify(added)} removed=${JSON.stringify(removed)} ${moved}`.trim());
    }
  }
  for (const sid of baseSk.keys()) {
    if (!other.skills.some((s) => s.id === sid)) out.push(`[skills.${sid}] category removed`);
  }

  const baseProjects = base.projects.map((p) => p.id);
  const newProjects = other.projects.map((p) => p.id);
  if (JSON.stringify(baseProjects) !== JSON.stringify(newProjects)) {
    out.push(`Projects: ${JSON.stringify(baseProjects)} -> ${JSON.stringify(newProjects)}`);
  }
  for (const p of other.projects) {
    if (p.reworded) out.push(`[project.${p.id}] description or stack reworded`);
  }

  if (out.length === 0) out.push('No differences from the base CV.');
  return out;
}
