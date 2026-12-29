#!/usr/bin/env node
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';
import { checkPdf, Taxonomy } from './checks/ats.js';
import { checkCoverLetter } from './checks/facts.js';
import { createSnapshot, restoreLatestSnapshot } from './core/changes.js';
import { CVError, diffCV, type Profile, resolveCV, type Variant } from './core/model.js';
import { lookupEvidence, totalExperienceYears } from './core/requirements.js';
import { saveStory, searchStories } from './core/stories.js';
import { buildCvPdf } from './render/cv.js';
import { buildCoverLetterPdf } from './render/letter.js';
import type { Language } from './render/locales.js';
import { dumpJson, loadJson, resolveWorkspace, slugify, tailoredPdfName } from './workspace.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const GUIDES_DIR = join(__dirname, '..', 'guides');

export function createJobHuntServer(overrideHome?: string): McpServer {
  const ws = resolveWorkspace(overrideHome);
  const server = new McpServer({
    name: 'job-hunt-mcp',
    version: '1.0.0',
  });

  const loadProfile = (lang: Language = 'en'): Profile => {
    const p = lang === 'de' && existsSync(ws.profileDe) ? ws.profileDe : ws.profileEn;
    return loadJson<Profile>(p);
  };

  const loadTaxonomy = (): Taxonomy => {
    if (!existsSync(ws.taxonomy)) return new Taxonomy([]);
    return new Taxonomy(loadJson(ws.taxonomy));
  };

  // --- Tools ---

  server.registerTool(
    'profile_get',
    {
      title: 'Get master profile',
      description: 'Return the master candidate fact base (profile.json or profile.de.json).',
      inputSchema: z.object({
        language: z.enum(['en', 'de']).default('en').describe('Profile language'),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ language }) => {
      const profile = loadProfile(language);
      return { content: [{ type: 'text', text: JSON.stringify(profile, null, 2) }] };
    },
  );

  server.registerTool(
    'evidence_lookup',
    {
      title: 'Look up evidence for a term',
      description: 'Search the master profile for deterministic proof of a skill, tool, or requirement term.',
      inputSchema: z.object({
        term: z.string().describe('Skill or requirement term to check'),
        language: z.enum(['en', 'de']).default('en'),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ term, language }) => {
      const profile = loadProfile(language);
      const mainVarPath = language === 'de' ? ws.mainVariantDe : ws.mainVariantEn;
      const mainVar = existsSync(mainVarPath) ? loadJson<Variant>(mainVarPath) : undefined;
      const ev = lookupEvidence(profile, term, loadTaxonomy(), mainVar);
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              { totalExperienceYears: totalExperienceYears(profile), evidence: ev },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  server.registerTool(
    'application_create',
    {
      title: 'Create application workspace',
      description: 'Create a new tailored application folder with job.md, variant.json, and meta.json.',
      inputSchema: z.object({
        company: z.string().describe('Company name'),
        role: z.string().describe('Exact role title as posted'),
        url: z.string().optional().default(''),
        language: z.enum(['en', 'de']).default('en'),
        nameOverride: z.string().optional().describe('Optional single word for PDF filename'),
        jobDescription: z.string().optional().describe('Full job posting text'),
      }),
    },
    async ({ company, role, url, language, nameOverride, jobDescription }) => {
      const today = new Date().toISOString().slice(0, 10);
      const folderName = `${today}_${slugify(company)}_${slugify(role)}`;
      const folder = join(ws.applicationsDir, folderName);
      if (existsSync(folder)) {
        return { isError: true, content: [{ type: 'text', text: `Application folder already exists: ${folderName}` }] };
      }
      const baseName = language === 'de' ? 'Gerald_Ofori_Lebenslauf.pdf' : 'Gerald_Ofori_CV.pdf';
      const outputName = tailoredPdfName(company, baseName, nameOverride, language);
      mkdirSync(folder, { recursive: true });

      const baseVarPath = language === 'de' && existsSync(ws.mainVariantDe) ? ws.mainVariantDe : ws.mainVariantEn;
      const variant = loadJson<Variant>(baseVarPath);
      variant.id = folderName;
      variant.language = language;
      dumpJson(join(folder, 'variant.json'), variant);

      const jobMd = `# ${company} — ${role}\n\n- URL: ${url}\n- Date: ${today}\n- Language: ${language}\n\n## Full job description\n\n${jobDescription ?? '(paste full posting here)'}\n`;
      writeFileSync(join(folder, 'job.md'), jobMd, 'utf8');

      const meta = {
        company,
        role,
        url,
        language,
        created: today,
        status: 'draft',
        output_name: outputName,
        output_dir: 'cvs',
      };
      dumpJson(join(folder, 'meta.json'), meta);
      return { content: [{ type: 'text', text: JSON.stringify({ folder: folderName, meta }, null, 2) }] };
    },
  );

  server.registerTool(
    'application_list',
    {
      title: 'List applications',
      description: 'List all tracked job applications and their statuses.',
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true },
    },
    async () => {
      if (!existsSync(ws.applicationsDir)) {
        return { content: [{ type: 'text', text: '[]' }] };
      }
      const rows = readdirSync(ws.applicationsDir)
        .filter((name) => existsSync(join(ws.applicationsDir, name, 'meta.json')))
        .map((name) => ({ folder: name, ...loadJson<Record<string, unknown>>(join(ws.applicationsDir, name, 'meta.json')) }));
      return { content: [{ type: 'text', text: JSON.stringify(rows, null, 2) }] };
    },
  );

  server.registerTool(
    'cv_build',
    {
      title: 'Build CV PDF',
      description: 'Resolve and render a CV PDF for main, main-de, or an application folder.',
      inputSchema: z.object({
        target: z.string().describe("'main', 'main-de', or application folder name"),
      }),
    },
    async ({ target }) => {
      try {
        let variantPath: string;
        let outPath: string;
        let lang: Language = 'en';
        if (target === 'main') {
          variantPath = ws.mainVariantEn;
          outPath = ws.mainPdfEn;
        } else if (target === 'main-de') {
          variantPath = ws.mainVariantDe;
          outPath = ws.mainPdfDe;
          lang = 'de';
        } else {
          const folder = join(ws.applicationsDir, target);
          const meta = loadJson<{ output_name: string; language?: Language }>(join(folder, 'meta.json'));
          variantPath = join(folder, 'variant.json');
          outPath = join(ws.home, meta.output_name);
          lang = meta.language ?? 'en';
        }
        const variant = loadJson<Variant>(variantPath);
        const cv = resolveCV(loadProfile(variant.language ?? lang), variant);
        await buildCvPdf(cv, outPath);
        return {
          content: [{ type: 'text', text: JSON.stringify({ built: outPath, warnings: cv.warnings }, null, 2) }],
        };
      } catch (err) {
        const msg = err instanceof CVError || err instanceof Error ? err.message : String(err);
        return { isError: true, content: [{ type: 'text', text: msg }] };
      }
    },
  );

  server.registerTool(
    'cv_check',
    {
      title: 'Run ATS check on CV PDF',
      description: 'Run deterministic ATS parse-health and keyword checks on a built CV PDF.',
      inputSchema: z.object({
        pdfPath: z.string().describe('Absolute path to the built PDF'),
        keywordsPath: z.string().optional().describe('Optional path to keywords.json'),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ pdfPath, keywordsPath }) => {
      const keywords = keywordsPath && existsSync(keywordsPath) ? loadJson(keywordsPath) : undefined;
      const report = await checkPdf(pdfPath, loadTaxonomy(), keywords as never);
      return { content: [{ type: 'text', text: JSON.stringify(report, null, 2) }] };
    },
  );

  server.registerTool(
    'cv_diff',
    {
      title: 'Diff tailored CV against main',
      description: 'Compare a tailored application variant against the main CV (EN or DE).',
      inputSchema: z.object({
        applicationFolder: z.string().describe('Application folder name'),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ applicationFolder }) => {
      const folder = join(ws.applicationsDir, applicationFolder);
      const variant = loadJson<Variant>(join(folder, 'variant.json'));
      const lang: Language = variant.language ?? 'en';
      const profile = loadProfile(lang);
      const baseVar = loadJson<Variant>(lang === 'de' ? ws.mainVariantDe : ws.mainVariantEn);
      const lines = diffCV(resolveCV(profile, baseVar), resolveCV(profile, variant));
      return { content: [{ type: 'text', text: lines.join('\n') }] };
    },
  );

  server.registerTool(
    'letter_save',
    {
      title: 'Validate and render cover letter',
      description: 'Run gerald-voice and fact-gate checks on a cover letter body, then render to PDF with no address line.',
      inputSchema: z.object({
        company: z.string().describe('Company name for filename'),
        body: z.string().describe('Cover letter prose body'),
        language: z.enum(['en', 'de']).default('en'),
        maxWords: z.number().optional().default(120),
      }),
    },
    async ({ company, body, language, maxWords }) => {
      const profile = loadProfile(language);
      const gate = checkCoverLetter(body, profile, { maxWords });
      if (!gate.passed) {
        return {
          isError: true,
          content: [{ type: 'text', text: JSON.stringify({ gate }, null, 2) }],
        };
      }
      mkdirSync(ws.coverLettersDir, { recursive: true });
      const safeCompany = company.trim().replace(/[^A-Za-z0-9]+/g, '_');
      const mdPath = join(ws.coverLettersDir, `Gerald_Ofori_${safeCompany}.md`);
      const pdfPath = join(ws.coverLettersDir, `Gerald_Ofori_${safeCompany}.pdf`);
      writeFileSync(mdPath, body.trim() + '\n', 'utf8');
      await buildCoverLetterPdf(profile, body, pdfPath, language);
      return {
        content: [{ type: 'text', text: JSON.stringify({ mdPath, pdfPath, gate }, null, 2) }],
      };
    },
  );

  server.registerTool(
    'cv_change_undo',
    {
      title: 'Undo last main CV change',
      description: 'Restore the latest snapshot of profile and main variants.',
      inputSchema: z.object({
        snapshotId: z.string().optional(),
      }),
    },
    async ({ snapshotId }) => {
      const restored = restoreLatestSnapshot(ws, snapshotId);
      return { content: [{ type: 'text', text: JSON.stringify({ restored }, null, 2) }] };
    },
  );

  server.registerTool(
    'cv_snapshot',
    {
      title: 'Snapshot main CV data',
      description: 'Create a backup snapshot of profile.json, profile.de.json, and main variants before editing.',
      inputSchema: z.object({}),
    },
    async () => {
      const id = createSnapshot(ws);
      return { content: [{ type: 'text', text: JSON.stringify({ snapshotId: id }, null, 2) }] };
    },
  );

  server.registerTool(
    'story_save',
    {
      title: 'Save a career story',
      description: 'Store a STAR-format career story in the local story bank.',
      inputSchema: z.object({
        title: z.string(),
        tags: z.array(z.string()),
        situation: z.string(),
        task: z.string(),
        action: z.string(),
        result: z.string(),
      }),
    },
    async (args) => {
      const saved = saveStory(ws.storiesDir, args);
      return { content: [{ type: 'text', text: JSON.stringify(saved, null, 2) }] };
    },
  );

  server.registerTool(
    'story_search',
    {
      title: 'Search career stories',
      description: 'Find saved STAR stories by keyword or tag.',
      inputSchema: z.object({
        query: z.string().optional(),
        tag: z.string().optional(),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ query, tag }) => {
      const results = searchStories(ws.storiesDir, query, tag);
      return { content: [{ type: 'text', text: JSON.stringify(results, null, 2) }] };
    },
  );

  server.registerTool(
    'guide_get',
    {
      title: 'Read a bundled guide',
      description: 'Read bundled guides (ats-checker, gerald-voice, cover-letter-writing, german-cv).',
      inputSchema: z.object({
        name: z.string().describe('Guide filename without .md'),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ name }) => {
      const safe = name.replace(/[^a-zA-Z0-9_-]/g, '');
      const file = join(GUIDES_DIR, `${safe}.md`);
      if (!existsSync(file)) {
        return { isError: true, content: [{ type: 'text', text: `Guide '${safe}' not found.` }] };
      }
      return { content: [{ type: 'text', text: readFileSync(file, 'utf8') }] };
    },
  );

  // --- Prompts ---

  server.registerPrompt(
    'apply_to_job',
    {
      title: 'Apply to a job posting',
      description: 'Run evidence-backed requirement analysis, tailoring, ATS check, and diff for a job posting.',
      argsSchema: {
        company: z.string(),
        role: z.string(),
        language: z.enum(['en', 'de']).default('en'),
      },
    },
    ({ company, role, language }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Tailor my ${language.toUpperCase()} CV for ${role} at ${company}. First call profile_get and evidence_lookup for each requirement. Never invent skills or numbers. Report gaps honestly and wait for my approval before finalizing.`,
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    'write_cover_letter',
    {
      title: 'Write a cover letter in Gerald voice',
      description: 'Load gerald-voice and cover-letter-writing guides, draft a <=120-word letter, and validate via letter_save.',
      argsSchema: {
        company: z.string(),
        role: z.string(),
        language: z.enum(['en', 'de']).default('en'),
      },
    },
    ({ company, role, language }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Draft a ${language.toUpperCase()} cover letter for ${role} at ${company}. Call guide_get for 'gerald-voice' and 'cover-letter-writing' first, pull verified facts via profile_get, keep the body at 120 words or fewer with no address line, and validate with letter_save.`,
          },
        },
      ],
    }),
  );

  return server;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  void serveStdio(() => createJobHuntServer());
}
