import { createWriteStream, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import type { Profile } from '../core/model.js';
import type { Language } from './locales.js';

const MM = 2.83464567;
const MARGIN_X = 24 * MM;
const MARGIN_Y = 22 * MM;
const CONTENT_W = 595.28 - 2 * MARGIN_X;
const DARK = '#222222';
const MUTED = '#444444';

const __dirname = dirname(fileURLToPath(import.meta.url));
const FONTS_DIR = join(__dirname, '..', '..', 'assets', 'fonts');

export async function buildCoverLetterPdf(
  profile: Profile,
  body: string,
  outPath: string,
  language: Language = 'en',
  dateOverride?: string,
): Promise<string> {
  mkdirSync(dirname(outPath), { recursive: true });

  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: MARGIN_Y, bottom: MARGIN_Y, left: MARGIN_X, right: MARGIN_X },
    info: {
      Title: `${profile.basics.name} — ${language === 'de' ? 'Anschreiben' : 'Cover Letter'}`,
      Author: profile.basics.name,
    },
  });

  doc.registerFont('Carlito', join(FONTS_DIR, 'Carlito-Regular.ttf'));
  doc.registerFont('Carlito-Bold', join(FONTS_DIR, 'Carlito-Bold.ttf'));

  const stream = createWriteStream(outPath);
  const done = new Promise<void>((resolve, reject) => {
    stream.on('finish', resolve);
    stream.on('error', reject);
    doc.on('error', reject);
  });
  doc.pipe(stream);

  // Header: name, email, phone, profile links, date — NO address/city line (standing preference)
  const { name, email, phone, links } = profile.basics;
  doc.font('Carlito-Bold').fontSize(13).fillColor(DARK).text(name, MARGIN_X, doc.y, { width: CONTENT_W });
  doc.y += 2;
  doc
    .font('Carlito')
    .fontSize(9.5)
    .fillColor(MUTED)
    .text(`${email}  ·  ${phone}`, MARGIN_X, doc.y, { width: CONTENT_W });

  if (links.length > 0) {
    doc.font('Carlito').fontSize(9.5).fillColor(MUTED);
    links.forEach((link, idx) => {
      const isLast = idx === links.length - 1;
      doc.text(link.label, { link: link.url, continued: !isLast });
      if (!isLast) {
        doc.text('  ·  ', { link: null as unknown as string, continued: true });
      }
    });
  }

  const now = new Date();
  const formattedDate =
    dateOverride ??
    `${String(now.getDate()).padStart(2, '0')}.${String(now.getMonth() + 1).padStart(2, '0')}.${now.getFullYear()}`;
  doc.y += 4;
  doc.font('Carlito').fontSize(9.5).fillColor(MUTED).text(formattedDate, MARGIN_X, doc.y, {
    width: CONTENT_W,
    align: 'right',
  });
  doc.y += 14;

  // Body paragraphs
  const paragraphs = body
    .trim()
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  for (const para of paragraphs) {
    doc.font('Carlito').fontSize(10.5).fillColor(DARK).text(para, MARGIN_X, doc.y, {
      width: CONTENT_W,
      lineGap: 3,
    });
    doc.y += 8;
  }

  doc.end();
  await done;
  return outPath;
}
