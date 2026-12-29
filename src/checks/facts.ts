import type { Profile } from '../core/model.js';

export const BANNED_AI_PHRASES = [
  'i am writing to express my interest',
  'i am excited to apply',
  'i hope this email finds you well',
  'thank you for taking the time',
  'passionate',
  'leverage',
  'spearhead',
  'delve',
  'tapestry',
  'testament',
  'seamless',
  'robust',
  'cutting-edge',
  'synergy',
  'proven track record',
  'fast-paced environment',
  'results-driven',
  'esteemed team',
];

export interface FactGateResult {
  passed: boolean;
  errors: string[];
  warnings: string[];
  wordCount: number;
}

function extractNumbers(text: string): string[] {
  const matches = text.match(/\b\d+(?:[.,]\d+)?%?\b/g) ?? [];
  return [...new Set(matches.map((m) => m.replace(/%$/, '')))];
}

function profileText(profile: Profile): string {
  return JSON.stringify(profile);
}

export function checkCoverLetter(
  body: string,
  profile: Profile,
  options: { maxWords?: number; allowedNumbers?: string[] } = {},
): FactGateResult {
  const maxWords = options.maxWords ?? 120;
  const errors: string[] = [];
  const warnings: string[] = [];

  const words = body.trim().split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  if (wordCount > maxWords) {
    errors.push(`Cover letter body is ${wordCount} words, exceeding the ${maxWords}-word limit.`);
  }

  // Check for banned AI tells (gerald-voice skill)
  const lower = body.toLowerCase();
  for (const phrase of BANNED_AI_PHRASES) {
    if (lower.includes(phrase)) {
      errors.push(`Contains banned AI-tell phrase: "${phrase}" (gerald-voice rule).`);
    }
  }

  // Check for bullet lists in prose letters
  if (/^\s*[-*•]\s+/m.test(body)) {
    errors.push('Cover letters must be prose paragraphs, not bullet lists (gerald-voice rule).');
  }

  // Check em-dash overuse (at most 1 allowed, prefer 0)
  const emDashes = (body.match(/—/g) ?? []).length;
  if (emDashes > 1) {
    warnings.push(`Found ${emDashes} em dashes; gerald-voice allows at most 1 (prefer 0).`);
  }

  // Check address line leak
  const city = profile.basics.location.split(',')[0].trim();
  const firstLine = body.trim().split('\n')[0] ?? '';
  if (city && firstLine.includes(profile.basics.location)) {
    errors.push(`Sender address line "${profile.basics.location}" must not appear in the cover letter.`);
  }

  // Fact gate: every whole number in the letter must trace to profile.json or allowedNumbers
  const sourceNumbers = new Set([
    ...extractNumbers(profileText(profile)),
    ...(options.allowedNumbers ?? []),
  ]);
  for (const num of extractNumbers(body)) {
    if (!sourceNumbers.has(num)) {
      errors.push(`Untraceable number "${num}" not found in profile.json.`);
    }
  }

  return {
    passed: errors.length === 0,
    errors,
    warnings,
    wordCount,
  };
}
