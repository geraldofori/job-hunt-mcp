import { readFileSync, statSync } from 'node:fs';
import { HEADING_LOOKUP } from '../render/locales.js';

export const WEIGHTS = {
  keyword_match: 0.4,
  skills_coverage: 0.2,
  title_match: 0.15,
  section_completeness: 0.15,
  date_consistency: 0.1,
} as const;

export const TIER_WEIGHT: Record<string, number> = {
  must_have: 3,
  strong: 2,
  nice_to_have: 1,
};

export const VARIANT_CREDIT = 0.5;
export const PASS_SCORE = 80.0;
export const STUFFING_LIMIT = 8;

export interface TaxonomyEntry {
  term: string;
  aliases?: string[];
  case_sensitive?: boolean;
  only_aliases_in_jd?: boolean;
}

export class Taxonomy {
  private byCanonical = new Map<string, TaxonomyEntry>();
  private aliasToCanonical = new Map<string, string>();

  constructor(data: { terms?: TaxonomyEntry[] } | TaxonomyEntry[]) {
    const entries = Array.isArray(data) ? data : (data.terms ?? []);
    for (const entry of entries) {
      this.byCanonical.set(entry.term.toLowerCase(), entry);
      this.aliasToCanonical.set(entry.term.toLowerCase(), entry.term);
      for (const alias of entry.aliases ?? []) {
        this.aliasToCanonical.set(alias.toLowerCase(), entry.term);
      }
    }
  }

  canonical(term: string): string | null {
    return this.aliasToCanonical.get(term.toLowerCase()) ?? null;
  }

  aliasesFor(term: string): string[] {
    const canon = this.canonical(term) ?? term;
    const entry = this.byCanonical.get(canon.toLowerCase());
    if (!entry) return [];
    const all = [entry.term, ...(entry.aliases ?? [])];
    return all.filter((a) => a.toLowerCase() !== term.toLowerCase());
  }

  caseSensitive(term: string): boolean {
    const canon = this.canonical(term) ?? term;
    return this.byCanonical.get(canon.toLowerCase())?.case_sensitive ?? false;
  }
}

export function normalizeText(text: string): string {
  return text.normalize('NFKC').replace(/\u00a0/g, ' ');
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function exactRegex(term: string, caseSensitive = false): RegExp {
  const escaped = escapeRegExp(term);
  return new RegExp(`(?<![A-Za-z0-9_])${escaped}(?![A-Za-z0-9_])`, caseSensitive ? 'g' : 'gi');
}

export function inflections(term: string): string[] {
  const out: string[] = [];
  if (term.length < 4) return out;
  if (term.endsWith('s') && !term.endsWith('ss')) {
    out.push(term.slice(0, -1));
  } else {
    out.push(`${term}s`);
  }
  return out;
}

export function matchTerm(
  text: string,
  term: string,
  aliases: string[] = [],
  caseSensitive = false,
): { status: 'exact' | 'variant' | 'missing'; exactCount: number; variantCount: number; via: string[] } {
  const exactMatches = text.match(exactRegex(term, caseSensitive)) ?? [];
  if (exactMatches.length > 0) {
    return { status: 'exact', exactCount: exactMatches.length, variantCount: 0, via: [term] };
  }
  const candidates = [...new Set([...aliases, ...inflections(term)])];
  let variantCount = 0;
  const via: string[] = [];
  for (const cand of candidates) {
    const m = text.match(exactRegex(cand, caseSensitive)) ?? [];
    if (m.length > 0) {
      variantCount += m.length;
      via.push(cand);
    }
  }
  return {
    status: variantCount > 0 ? 'variant' : 'missing',
    exactCount: 0,
    variantCount,
    via,
  };
}

export function segmentSections(text: string): Record<string, string> {
  const sections: Record<string, string[]> = { header: [] };
  let current = 'header';
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const mapped = HEADING_LOOKUP[line.toUpperCase()];
    if (mapped) {
      current = mapped;
      sections[current] ??= [];
      continue;
    }
    sections[current].push(line);
  }
  return Object.fromEntries(Object.entries(sections).map(([k, v]) => [k, v.join('\n')]));
}

const EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.-]+/;
const PHONE_RE = /\+?\d[\d\s().-]{7,}\d/;
const DATE_FORMATS: Record<string, RegExp> = {
  'MM/YYYY': /\b(?:0[1-9]|1[0-2])\/(?:19|20)\d{2}\b/g,
  'Month YYYY': /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec|Mär|Mai|Okt|Dez)[a-zäöü]*\.?\s+(?:19|20)\d{2}\b/gi,
  'YYYY-MM': /\b(?:19|20)\d{2}-(?:0[1-9]|1[0-2])\b/g,
};

export function dateConsistency(text: string): { score: number | null; counts: Record<string, number> } {
  const counts: Record<string, number> = {};
  let total = 0;
  let max = 0;
  for (const [name, rx] of Object.entries(DATE_FORMATS)) {
    const c = (text.match(rx) ?? []).length;
    counts[name] = c;
    total += c;
    if (c > max) max = c;
  }
  if (total < 2) return { score: null, counts };
  return { score: Math.round((1000 * max) / total) / 10, counts };
}

export function titleMatch(headerText: string, titleKeywords: string[]): { score: number | null; note: string } {
  if (!titleKeywords.length) return { score: null, note: 'no title keywords given' };
  const hay = normalizeText(headerText);
  for (const title of titleKeywords) {
    const cleaned = title.replace(/\s*\((?:m\/w\/d|w\/m\/d|m\/f\/d|f\/m\/d)\)/gi, '').trim();
    if (exactRegex(cleaned).test(hay)) {
      return { score: 100, note: `exact title '${cleaned}' found near the top` };
    }
  }
  for (const title of titleKeywords) {
    const words = title
      .replace(/\s*\((?:m\/w\/d|w\/m\/d|m\/f\/d|f\/m\/d)\)/gi, '')
      .split(/\W+/)
      .filter((w) => w.length > 2);
    if (words.length > 0 && words.every((w) => exactRegex(w).test(hay))) {
      return { score: 60, note: `all words of '${title}' found near the top, but not as that exact phrase` };
    }
  }
  return { score: 0, note: "none of the posting's title keywords appear near the top" };
}

export interface AtsReport {
  pdf: string;
  pages: number;
  overall: number;
  passed: boolean;
  verdict: string;
  subScores: Record<string, number | null>;
  health: Array<{ status: 'PASS' | 'WARN' | 'FAIL' | 'INFO'; check: string; detail: string }>;
  notes: string[];
  results: Array<{
    term: string;
    tier: string;
    status: 'exact' | 'variant' | 'missing';
    where: string[];
  }>;
}

export async function extractPdfText(pdfPath: string): Promise<{ text: string; pages: number; bytes: number }> {
  const buf = readFileSync(pdfPath);
  const bytes = statSync(pdfPath).size;
  // Dynamic import of pdfjs-dist legacy build for Node.js
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buf), useSystemFonts: true });
  const doc = await loadingTask.promise;
  const pageTexts: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const lines: string[] = [];
    let currentLine = '';
    let lastY: number | null = null;
    for (const item of content.items as Array<{ str?: string; transform?: number[] }>) {
      if (!item.str) continue;
      const y = item.transform ? Math.round(item.transform[5]) : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 3) {
        lines.push(currentLine.trim());
        currentLine = item.str;
      } else {
        currentLine += (currentLine && !currentLine.endsWith(' ') && !item.str.startsWith(' ') ? ' ' : '') + item.str;
      }
      lastY = y;
    }
    if (currentLine.trim()) lines.push(currentLine.trim());
    pageTexts.push(lines.join('\n'));
  }
  return { text: pageTexts.join('\n'), pages: doc.numPages, bytes };
}

export async function checkPdf(
  pdfPath: string,
  taxonomy: Taxonomy,
  keywordsData?: {
    title_keywords?: string[];
    must_have?: Array<{ term: string; aliases?: string[] }>;
    strong?: Array<{ term: string; aliases?: string[] }>;
    nice_to_have?: Array<{ term: string; aliases?: string[] }>;
  },
): Promise<AtsReport> {
  const facts = await extractPdfText(pdfPath);
  const text = normalizeText(facts.text);
  const sections = segmentSections(text);
  const headerZone = text.slice(0, 700);

  const flat: Array<{ term: string; tier: string; aliases: string[] }> = [];
  if (keywordsData) {
    for (const tier of ['must_have', 'strong', 'nice_to_have'] as const) {
      for (const item of keywordsData[tier] ?? []) {
        flat.push({
          term: item.term,
          tier,
          aliases: [...new Set([...(item.aliases ?? []), ...taxonomy.aliasesFor(item.term)])],
        });
      }
    }
  }

  const results = flat.map((item) => {
    const m = matchTerm(text, item.term, item.aliases, taxonomy.caseSensitive(item.term));
    const where: string[] = [];
    if (m.status !== 'missing') {
      for (const [secName, secText] of Object.entries(sections)) {
        if (matchTerm(secText, item.term, item.aliases, taxonomy.caseSensitive(item.term)).status !== 'missing') {
          where.push(secName);
        }
      }
    }
    return { term: item.term, tier: item.tier, status: m.status, where };
  });

  const totalW = results.reduce((acc, r) => acc + TIER_WEIGHT[r.tier], 0);
  const keywordScore =
    totalW > 0
      ? Math.round(
          (1000 *
            results.reduce(
              (acc, r) => acc + TIER_WEIGHT[r.tier] * (r.status === 'exact' ? 1 : r.status === 'variant' ? VARIANT_CREDIT : 0),
              0,
            )) /
            totalW,
        ) / 10
      : null;

  const musts = results.filter((r) => r.tier === 'must_have');
  const skillsText = sections.skills ?? '';
  const skillsScore =
    musts.length > 0
      ? Math.round(
          (1000 *
            musts.filter((r) => {
              const item = flat.find((i) => i.term === r.term)!;
              return matchTerm(skillsText, r.term, item.aliases, taxonomy.caseSensitive(r.term)).status !== 'missing';
            }).length) /
            musts.length,
        ) / 10
      : null;

  const titleRes = titleMatch(headerZone, keywordsData?.title_keywords ?? []);
  const notes: string[] = [];
  let completeScore = 0;
  if (EMAIL_RE.test(text)) completeScore += 25;
  else notes.push('no email address found');
  if (PHONE_RE.test(text)) completeScore += 15;
  else notes.push('no phone number found');
  for (const [key, w] of [
    ['experience', 20],
    ['education', 15],
    ['skills', 15],
    ['profile', 10],
  ] as const) {
    if ((sections[key] ?? '').trim()) completeScore += w;
    else notes.push(`section '${key}' not detected`);
  }

  const datesRes = dateConsistency(text);
  const subScores: Record<string, number | null> = {
    keyword_match: keywordScore,
    skills_coverage: skillsScore,
    title_match: titleRes.score,
    section_completeness: completeScore,
    date_consistency: datesRes.score,
  };

  let weighted = 0;
  let weightSum = 0;
  for (const [k, v] of Object.entries(subScores)) {
    if (v !== null) {
      const w = WEIGHTS[k as keyof typeof WEIGHTS];
      weighted += v * w;
      weightSum += w;
    }
  }
  const overall = weightSum > 0 ? Math.round((weighted / weightSum) * 10) / 10 : 0;

  const health: AtsReport['health'] = [];
  const add = (ok: boolean, check: string, detail: string, warnOnly = false) => {
    health.push({ status: ok ? 'PASS' : warnOnly ? 'WARN' : 'FAIL', check, detail });
  };

  add(text.trim().length >= 500, 'Text layer', `${text.trim().length} characters extracted`);
  add(facts.pages <= 2, 'Page count', `${facts.pages} page(s); keep to 2 or fewer`, true);
  add(facts.bytes < 2.5 * 1024 * 1024, 'File size', `${Math.round(facts.bytes / 1024)} KB (limit 2.5 MB)`);
  const missingSections = ['experience', 'education', 'skills'].filter((s) => !(sections[s] ?? '').trim());
  add(
    missingSections.length === 0,
    'Standard section headings',
    `found: ${Object.keys(sections).filter((k) => k !== 'header').join(', ')}` +
      (missingSections.length ? `; missing: ${JSON.stringify(missingSections)}` : ''),
  );
  add(Boolean((sections.profile ?? '').trim()), 'Profile section', 'summary near the top detected', true);
  add(EMAIL_RE.test(headerZone) && PHONE_RE.test(headerZone), 'Contact details in header zone', 'email and phone present as plain text');

  const hasFail = health.some((h) => h.status === 'FAIL');
  const missingMust = musts.some((r) => r.status === 'missing');
  const passed = !hasFail && !missingMust && overall >= PASS_SCORE;
  const verdict = passed ? 'PASS (heuristic estimate)' : 'NEEDS WORK (heuristic estimate)';

  return {
    pdf: pdfPath,
    pages: facts.pages,
    overall,
    passed,
    verdict,
    subScores,
    health,
    notes,
    results,
  };
}
