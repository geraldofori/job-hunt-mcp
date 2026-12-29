import { createWriteStream, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import type { ResolvedCV } from '../core/model.js';
import { HEADINGS_BY_LANG, LABELS_BY_LANG } from './locales.js';

const CM = 28.3464567;
const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const MARGIN_LEFT = 2.5 * CM;
const MARGIN_RIGHT = 2.0 * CM;
const MARGIN_TOP = 2.0 * CM;
const MARGIN_BOTTOM = 2.0 * CM;
const CONTENT_W = A4_WIDTH - MARGIN_LEFT - MARGIN_RIGHT;

const DARK = '#222222';
const MUTED = '#333333';

const __dirname = dirname(fileURLToPath(import.meta.url));
const FONTS_DIR = join(__dirname, '..', '..', 'assets', 'fonts');

function registerFonts(doc: PDFKit.PDFDocument): void {
  doc.registerFont('Carlito', join(FONTS_DIR, 'Carlito-Regular.ttf'));
  doc.registerFont('Carlito-Bold', join(FONTS_DIR, 'Carlito-Bold.ttf'));
  doc.registerFont('Carlito-Italic', join(FONTS_DIR, 'Carlito-Italic.ttf'));
}

function ensureSpace(doc: PDFKit.PDFDocument, neededHeight: number): void {
  if (doc.y + neededHeight > A4_HEIGHT - MARGIN_BOTTOM) {
    doc.addPage();
  }
}

function drawRule(doc: PDFKit.PDFDocument, thickness = 0.8, spaceBefore = 1, spaceAfter = 4): void {
  doc.y += spaceBefore;
  const y = doc.y;
  doc
    .save()
    .strokeColor(DARK)
    .lineWidth(thickness)
    .moveTo(MARGIN_LEFT, y)
    .lineTo(MARGIN_LEFT + CONTENT_W, y)
    .stroke()
    .restore();
  doc.y = y + thickness + spaceAfter;
}

export async function buildCvPdf(cv: ResolvedCV, outPath: string): Promise<string> {
  mkdirSync(dirname(outPath), { recursive: true });
  const lang = cv.language ?? 'en';
  const headings = HEADINGS_BY_LANG[lang] ?? HEADINGS_BY_LANG.en;
  const labels = LABELS_BY_LANG[lang] ?? LABELS_BY_LANG.en;

  const doc = new PDFDocument({
    size: 'A4',
    margins: {
      top: MARGIN_TOP,
      bottom: MARGIN_BOTTOM,
      left: MARGIN_LEFT,
      right: MARGIN_RIGHT,
    },
    info: {
      Title: `${cv.name} — ${labels.docTitle}`,
      Author: cv.name,
      CreationDate: new Date('2026-01-01T00:00:00Z'),
    },
  });

  registerFonts(doc);

  const stream = createWriteStream(outPath);
  const done = new Promise<void>((resolve, reject) => {
    stream.on('finish', resolve);
    stream.on('error', reject);
    doc.on('error', reject);
  });
  doc.pipe(stream);

  // Header
  doc.font('Carlito-Bold').fontSize(20).fillColor(DARK).text(cv.name, MARGIN_LEFT, doc.y, {
    width: CONTENT_W,
    lineGap: 2,
  });
  doc.y += 2;
  doc.font('Carlito-Bold').fontSize(13).fillColor(DARK).text(cv.title, MARGIN_LEFT, doc.y, {
    width: CONTENT_W,
  });
  doc.y += 4;
  doc
    .font('Carlito')
    .fontSize(10)
    .fillColor(MUTED)
    .text(`${cv.phone}  |  ${cv.email}  |  ${cv.location}`, MARGIN_LEFT, doc.y, {
      width: CONTENT_W,
    });
  doc.y += 1;

  // Clickable contact links on one line
  doc.font('Carlito').fontSize(10).fillColor(MUTED);
  cv.links.forEach((link, idx) => {
    const isLast = idx === cv.links.length - 1;
    doc.text(link.label, {
      link: link.url,
      continued: !isLast,
    });
    if (!isLast) {
      doc.text('  |  ', { link: null as unknown as string, continued: true });
    }
  });

  doc.y += 4;
  drawRule(doc, 1.2, 0, 2);

  const drawHeading = (key: string) => {
    ensureSpace(doc, 44);
    doc.y += 10;
    doc.font('Carlito-Bold').fontSize(13).fillColor(DARK).text(headings[key], MARGIN_LEFT, doc.y, {
      width: CONTENT_W,
    });
    drawRule(doc, 0.8, 1, 4);
  };

  for (const key of cv.sections) {
    if (key === 'profile') {
      drawHeading(key);
      doc.font('Carlito').fontSize(11).fillColor(DARK).text(cv.summary, MARGIN_LEFT, doc.y, {
        width: CONTENT_W,
        lineGap: 2,
      });
      if (cv.options?.availabilityLine) {
        doc.y += 3;
        doc
          .font('Carlito-Italic')
          .fontSize(10)
          .fillColor(MUTED)
          .text(cv.options.availabilityLine, MARGIN_LEFT, doc.y, { width: CONTENT_W });
      }
    } else if (key === 'experience' && cv.experience.length > 0) {
      drawHeading(key);
      cv.experience.forEach((job, idx) => {
        if (idx > 0) doc.y += 4;
        ensureSpace(doc, 42);
        doc
          .font('Carlito-Bold')
          .fontSize(11)
          .fillColor(DARK)
          .text(`${job.header}  |  ${job.dates}`, MARGIN_LEFT, doc.y, { width: CONTENT_W });
        doc.y += 1;
        doc
          .font('Carlito-Italic')
          .fontSize(10)
          .fillColor(MUTED)
          .text(job.meta_line, MARGIN_LEFT, doc.y, { width: CONTENT_W });
        doc.y += 2;
        for (const bullet of job.bullets) {
          doc
            .font('Carlito')
            .fontSize(10.5)
            .fillColor(DARK)
            .text(`• ${bullet.text}`, MARGIN_LEFT + 10, doc.y, {
              width: CONTENT_W - 10,
              lineGap: 1.5,
            });
          doc.y += 1.5;
        }
      });
    } else if (key === 'skills' && cv.skills.length > 0) {
      drawHeading(key);
      for (const cat of cv.skills) {
        doc
          .font('Carlito-Bold')
          .fontSize(10.5)
          .fillColor(DARK)
          .text(`${cat.label}: `, MARGIN_LEFT, doc.y, { width: CONTENT_W, continued: true })
          .font('Carlito')
          .text(cat.items.join(', '));
        doc.y += 2;
      }
    } else if (key === 'projects' && cv.projects.length > 0) {
      drawHeading(key);
      for (const proj of cv.projects) {
        ensureSpace(doc, 38);
        doc.y += 4;
        doc.font('Carlito-Bold').fontSize(10.5).fillColor(DARK).text(proj.name, MARGIN_LEFT, doc.y, {
          width: CONTENT_W,
        });
        doc.y += 1;
        doc
          .font('Carlito-Italic')
          .fontSize(10)
          .fillColor(DARK)
          .text(proj.description, MARGIN_LEFT, doc.y, { width: CONTENT_W, lineGap: 1.5 });
        doc
          .font('Carlito-Italic')
          .fontSize(10)
          .fillColor(MUTED)
          .text(`${labels.stack}: ${proj.stack.join(', ')}`, MARGIN_LEFT, doc.y, { width: CONTENT_W });
        doc.y += 2;
      }
    } else if (key === 'education' && cv.education.length > 0) {
      drawHeading(key);
      cv.education.forEach((edu, idx) => {
        if (idx > 0) doc.y += 3;
        ensureSpace(doc, 32);
        doc
          .font('Carlito-Bold')
          .fontSize(11)
          .fillColor(DARK)
          .text(`${edu.header}  |  ${edu.dates}`, MARGIN_LEFT, doc.y, { width: CONTENT_W });
        if (edu.coursework) {
          doc
            .font('Carlito-Italic')
            .fontSize(10)
            .fillColor(DARK)
            .text(`${labels.coursework}: ${edu.coursework}`, MARGIN_LEFT, doc.y, {
              width: CONTENT_W,
              lineGap: 1.5,
            });
          doc.y += 2;
        }
      });
    } else if (key === 'certifications' && cv.certifications.length > 0) {
      drawHeading(key);
      for (const cert of cv.certifications) {
        doc.font('Carlito').fontSize(10.5).fillColor(DARK).text(cert, MARGIN_LEFT, doc.y, {
          width: CONTENT_W,
        });
        doc.y += 2;
      }
    } else if (key === 'languages' && cv.languages.length > 0) {
      drawHeading(key);
      for (const langItem of cv.languages) {
        doc
          .font('Carlito-Bold')
          .fontSize(10.5)
          .fillColor(DARK)
          .text(`${langItem.label}: `, MARGIN_LEFT, doc.y, { width: CONTENT_W, continued: true })
          .font('Carlito')
          .text(langItem.value);
        doc.y += 2;
      }
    }
  }

  if (cv.options?.closingPlaceDate) {
    const city = cv.location.split(',')[0].trim();
    const now = new Date();
    const dateStr =
      lang === 'de'
        ? `${String(now.getDate()).padStart(2, '0')}.${String(now.getMonth() + 1).padStart(2, '0')}.${now.getFullYear()}`
        : now.toISOString().slice(0, 10);
    doc.y += 14;
    doc.font('Carlito').fontSize(10).fillColor(MUTED).text(`${city}, ${dateStr}`, MARGIN_LEFT, doc.y, {
      width: CONTENT_W,
    });
  }

  doc.end();
  await done;
  return outPath;
}
