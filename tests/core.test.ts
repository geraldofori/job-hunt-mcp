import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkPdf, Taxonomy, matchTerm, segmentSections } from '../src/checks/ats.js';
import { checkCoverLetter } from '../src/checks/facts.js';
import { CVError, diffCV, type Profile, resolveCV, type Variant } from '../src/core/model.js';
import { lookupEvidence, totalExperienceYears } from '../src/core/requirements.js';
import { saveStory, searchStories } from '../src/core/stories.js';
import { buildCvPdf } from '../src/render/cv.js';
import { buildCoverLetterPdf } from '../src/render/letter.js';
import { companyToken, loadJson, tailoredPdfName } from '../src/workspace.js';

const EXAMPLE_PROFILE = loadJson<Profile>(resolve('examples/candidate/data/profile.json'));
const EXAMPLE_MAIN = loadJson<Variant>(resolve('examples/candidate/data/variants/main.json'));

describe('workspace naming', () => {
  it('skips leading The and preserves capitalization', () => {
    expect(companyToken('The Acme Corp')).toBe('Acme');
    expect(tailoredPdfName('Infineon Technologies', 'Gerald_Ofori_CV.pdf')).toBe('Gerald_Ofori_CV_Infineon.pdf');
    expect(tailoredPdfName('Infineon Technologies', 'Gerald_Ofori_CV.pdf', undefined, 'de')).toBe(
      'Gerald_Ofori_Lebenslauf_Infineon.pdf',
    );
  });
});

describe('fact model truth gate', () => {
  it('resolves the example main variant cleanly', () => {
    const cv = resolveCV(EXAMPLE_PROFILE, EXAMPLE_MAIN);
    expect(cv.name).toBe('Alex Rivera');
    expect(cv.experience).toHaveLength(2);
    expect(cv.warnings).toHaveLength(0);
  });

  it('rejects unknown skills and bullets', () => {
    expect(() =>
      resolveCV(EXAMPLE_PROFILE, {
        ...EXAMPLE_MAIN,
        skills: [{ category: 'languages', items: ['TypeScript', 'Haskell'] }],
      }),
    ).toThrow(CVError);

    expect(() =>
      resolveCV(EXAMPLE_PROFILE, {
        ...EXAMPLE_MAIN,
        experience: [{ id: 'nordic-pay', bullets: ['nonexistent-bullet'] }],
      }),
    ).toThrow(CVError);
  });

  it('reports differences between main and tailored variants', () => {
    const base = resolveCV(EXAMPLE_PROFILE, EXAMPLE_MAIN);
    const tailored = resolveCV(EXAMPLE_PROFILE, {
      ...EXAMPLE_MAIN,
      title: 'Frontend Engineer',
    });
    expect(diffCV(base, tailored)).toContain("Role line: 'Software Engineer' -> 'Frontend Engineer'");
  });
});

describe('PDF rendering and ATS checks (EN + DE)', () => {
  it('renders a parseable PDF and passes ATS health checks', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'job-hunt-mcp-'));
    const outPdf = join(dir, 'Alex_Rivera_CV.pdf');
    const cv = resolveCV(EXAMPLE_PROFILE, EXAMPLE_MAIN);
    await buildCvPdf(cv, outPdf);
    expect(existsSync(outPdf)).toBe(true);

    const report = await checkPdf(outPdf, new Taxonomy([]), {
      title_keywords: ['Software Engineer'],
      must_have: [{ term: 'TypeScript' }, { term: 'React' }],
    });
    expect(report.pages).toBeLessThanOrEqual(2);
    expect(report.passed).toBe(true);
    expect(report.overall).toBeGreaterThanOrEqual(80);
  });

  it('recognizes German section headings in segmentSections', () => {
    const sections = segmentSections('KURZPROFIL\nHallo\nBERUFSERFAHRUNG\nDev\nTECHNISCHE KENNTNISSE\nTS\nAUSBILDUNG\nTU');
    expect(sections.profile).toContain('Hallo');
    expect(sections.experience).toContain('Dev');
    expect(sections.skills).toContain('TS');
    expect(sections.education).toContain('TU');
  });

  it('matches exact and plural terms without substring false positives', () => {
    expect(matchTerm('Uses C and Python', 'C', [], true).status).toBe('exact');
    expect(matchTerm('Uses React and TypeScript', 'C', [], true).status).toBe('missing');
  });
});

describe('evidence lookup and cover-letter fact gate', () => {
  it('finds evidence and calculates experience years without double-counting overlap', () => {
    const ev = lookupEvidence(EXAMPLE_PROFILE, 'Playwright', undefined, EXAMPLE_MAIN);
    expect(ev.found).toBe(true);
    expect(ev.inMainRunningText).toBe(true);
    expect(totalExperienceYears(EXAMPLE_PROFILE, new Date('2026-12-29'))).toBeGreaterThan(5);
  });

  it('rejects invented numbers and banned AI phrases in cover letters', async () => {
    const bad = 'I am excited to apply! I led 99 engineers and leverage seamless synergy.';
    const res = checkCoverLetter(bad, EXAMPLE_PROFILE);
    expect(res.passed).toBe(false);
    expect(res.errors.some((e) => e.includes('Untraceable number "99"'))).toBe(true);
    expect(res.errors.some((e) => e.includes('banned AI-tell'))).toBe(true);

    const good =
      'Dear Team,\n\nYour checkout reliability role matches my work at NordicPay, where I built a React and TypeScript flow serving 120,000 monthly transactions and raised coverage to 92%.\n\nLet us talk soon.\n\nBest,\nAlex Rivera';
    const ok = checkCoverLetter(good, EXAMPLE_PROFILE);
    expect(ok.passed).toBe(true);

    const dir = mkdtempSync(join(tmpdir(), 'job-hunt-letter-'));
    const outPdf = join(dir, 'letter.pdf');
    await buildCoverLetterPdf(EXAMPLE_PROFILE, good, outPdf, 'en');
    expect(existsSync(outPdf)).toBe(true);
  });

  it('saves and searches career stories', () => {
    const dir = mkdtempSync(join(tmpdir(), 'job-hunt-stories-'));
    saveStory(dir, {
      title: 'Checkout migration',
      tags: ['react', 'payments'],
      situation: 'Legacy checkout was slow.',
      task: 'Rebuild in React.',
      action: 'Shipped modular TypeScript flow.',
      result: 'Handled 120,000 monthly transactions.',
    });
    expect(searchStories(dir, undefined, 'payments')).toHaveLength(1);
    expect(searchStories(dir, 'modular')).toHaveLength(1);
  });
});
